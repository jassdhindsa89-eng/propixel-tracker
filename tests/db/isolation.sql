-- Business isolation tests. Any failed check raises an exception and the
-- runner (tests/db/run.sh) exits non-zero.
\set ON_ERROR_STOP on

-- Helpers -------------------------------------------------------------
create or replace function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid)::text, false);
  execute 'set role authenticated';
end $$;

create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FAIL: %', what; end if;
  raise notice 'ok   %', what;
end $$;

-- 1. Every table in public has row level security on ---------------------
reset role;
select pg_temp.check(
  not exists (
    select 1 from pg_tables
    where schemaname = 'public' and not rowsecurity
  ),
  'every public table has row level security enabled'
);

-- 2. Two users, one business each ------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select public.create_business('Pro Pixel IT Ltd', 'corporation', 'BC') as biz_a \gset
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select public.create_business('Other Firm Inc', 'corporation', 'ON') as biz_b \gset
select set_config('test.biz_a', :'biz_a', false);

-- 3. B cannot see, change or join A's business -----------------------------
select pg_temp.check((select count(*) from public.businesses) = 1, 'B sees only its own business');
select pg_temp.check((select count(*) from public.businesses where id = :'biz_a') = 0, 'B cannot read A''s business');
select pg_temp.check((select count(*) from public.business_members where business_id = :'biz_a') = 0, 'B cannot list A''s members');

update public.businesses set name = 'hijacked' where id = :'biz_a';
reset role;
select pg_temp.check((select name from public.businesses where id = :'biz_a') = 'Pro Pixel IT Ltd', 'B cannot rename A''s business');

do $$
declare a uuid;
begin
  reset role;
  select id into a from public.businesses where name = 'Pro Pixel IT Ltd';
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b"}', false);
  set role authenticated;
  begin
    insert into public.business_members (business_id, user_id, role) values (a, '00000000-0000-0000-0000-00000000000b', 'owner');
    raise exception 'FAIL: B added itself to A''s business';
  exception when insufficient_privilege then
    raise notice 'ok   B cannot add itself to A''s business';
  end;
end $$;

delete from public.businesses where id = :'biz_a';
reset role;
select pg_temp.check((select count(*) from public.businesses where id = :'biz_a') = 1, 'B cannot delete A''s business');

-- 4. Owner rules -------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) from public.businesses) = 1, 'A sees only its own business');
delete from public.business_members where business_id = :'biz_a' and user_id = '00000000-0000-0000-0000-00000000000a';
reset role;
select pg_temp.check((select count(*) from public.business_members where business_id = :'biz_a') = 1, 'owner cannot remove themselves');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
update public.businesses set created_by = '00000000-0000-0000-0000-00000000000b' where id = :'biz_a';
reset role;
select pg_temp.check(
  (select created_by from public.businesses where id = :'biz_a') = '00000000-0000-0000-0000-00000000000a',
  'created_by cannot be rewritten'
);

-- 5. A member (not owner) can read but not manage --------------------------
insert into public.business_members (business_id, user_id, role) values (:'biz_a', '00000000-0000-0000-0000-00000000000c', 'member');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select count(*) from public.businesses where id = :'biz_a') = 1, 'member can read the business');
update public.businesses set name = 'renamed by member' where id = :'biz_a';
reset role;
select pg_temp.check((select name from public.businesses where id = :'biz_a') = 'Pro Pixel IT Ltd', 'member cannot rename the business');

-- 6. Signed-out visitors see nothing ----------------------------------------
select set_config('request.jwt.claims', '', false);
set role anon;
do $$ begin
  perform 1 from public.businesses;
  raise exception 'FAIL: anon can query businesses';
exception when insufficient_privilege then
  raise notice 'ok   signed-out visitors cannot query businesses';
end $$;
reset role;

-- 7. create_business needs a signed-in user ---------------------------------
select set_config('request.jwt.claims', '', false);
set role authenticated;
do $$ begin
  perform public.create_business('Ghost Ltd', 'corporation', 'BC');
  raise exception 'FAIL: create_business worked without a user';
exception when insufficient_privilege then
  raise notice 'ok   create_business requires a signed-in user';
end $$;
reset role;

-- 8. Tax rates --------------------------------------------------------------
select pg_temp.check((select hst from public.tax_rate_on('NS', '2025-03-31')) = 0.15, 'NS HST 15% before 2025-04-01');
select pg_temp.check((select hst from public.tax_rate_on('NS', '2025-04-01')) = 0.14, 'NS HST 14% from 2025-04-01');
select pg_temp.check((select pst from public.tax_rate_on('BC', '2026-12-15')) = 0.07, 'BC PST 7%');
select pg_temp.check((select count(distinct province) from public.tax_rates) = 13, 'all 13 provinces and territories have a rate');


-- 9. Documents --------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
insert into public.documents (business_id, file_name, mime_type, size_bytes, storage_path)
  values (:'biz_a', 'receipt.pdf', 'application/pdf', 1000, 'attacker/chosen')
  returning id as doc_a, storage_path as path_a \gset
select pg_temp.check(:'path_a' = :'biz_a' || '/' || :'doc_a', 'storage path is derived from business and document id');

-- A uploads the file for its document.
insert into storage.objects (bucket_id, name) values ('documents', :'path_a');
select pg_temp.check((select count(*) from storage.objects where name = :'path_a') = 1, 'A can upload the file for its own document');

-- A cannot upload to a path with no document row.
do $$ begin
  insert into storage.objects (bucket_id, name) values ('documents', gen_random_uuid()::text || '/' || gen_random_uuid()::text);
  raise exception 'FAIL: upload without a document row';
exception when insufficient_privilege then
  raise notice 'ok   cannot upload a file without a document row';
end $$;

-- Once read, the document no longer accepts a replacement file.
update public.documents set status = 'needs_review', extracted = '{"total": 1}' where id = :'doc_a';
delete from storage.objects where name = :'path_a';
do $$ begin
  insert into storage.objects (bucket_id, name) select 'documents', storage_path from public.documents limit 1;
  raise exception 'FAIL: replaced the file after reading';
exception when insufficient_privilege then
  raise notice 'ok   cannot replace a file once the document has been read';
end $$;
reset role;
insert into storage.objects (bucket_id, name) values ('documents', :'path_a');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');

-- Immutable columns.
update public.documents set business_id = :'biz_b', file_name = 'x.pdf' where id = :'doc_a';
reset role;
select pg_temp.check(
  (select business_id = :'biz_a' and file_name = 'receipt.pdf' from public.documents where id = :'doc_a'),
  'a document cannot be moved to another business or renamed'
);

-- B cannot see, change, delete or download A's document.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) from public.documents) = 0, 'B cannot see A''s documents');
select pg_temp.check((select count(*) from storage.objects where name = :'path_a') = 0, 'B cannot see A''s files');
update public.documents set confirmed = '{"total": 999}' where id = :'doc_a';
delete from public.documents where id = :'doc_a';
delete from storage.objects where name = :'path_a';
reset role;
select pg_temp.check((select confirmed is null from public.documents where id = :'doc_a'), 'B cannot edit A''s document');
select pg_temp.check((select count(*) from storage.objects where name = :'path_a') = 1, 'B cannot delete A''s file');

reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
do $$ begin
  insert into public.documents (business_id, file_name, mime_type, size_bytes)
    values (current_setting('test.biz_a')::uuid, 'evil.pdf', 'application/pdf', 1);
  raise exception 'FAIL: B created a document in A''s business';
exception when insufficient_privilege then
  raise notice 'ok   B cannot add a document to A''s business';
end $$;
reset role;

-- Document rules.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
do $$ begin
  insert into public.documents (business_id, file_name, mime_type, size_bytes)
    values (current_setting('test.biz_a')::uuid, 'virus.exe', 'application/x-msdownload', 1);
  raise exception 'FAIL: accepted an .exe';
exception when check_violation then
  raise notice 'ok   only PDF and image files are accepted';
end $$;
do $$ begin
  insert into public.documents (business_id, file_name, mime_type, size_bytes, status)
    values (current_setting('test.biz_a')::uuid, 'pre-read.pdf', 'application/pdf', 1, 'confirmed');
  raise exception 'FAIL: inserted an already confirmed document';
exception when insufficient_privilege then
  raise notice 'ok   new documents start as uploaded';
end $$;
reset role;

-- 10. AI usage log ------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
insert into public.ai_usage (business_id, document_id, model, input_tokens, output_tokens)
  values (:'biz_a', :'doc_a', 'claude-opus-5-5', 1200, 300);
do $$ begin
  delete from public.ai_usage;
  raise exception 'FAIL: deleted AI usage';
exception when insufficient_privilege then
  raise notice 'ok   users cannot delete AI usage';
end $$;
do $$ begin
  update public.ai_usage set input_tokens = 0;
  raise exception 'FAIL: edited AI usage';
exception when insufficient_privilege then
  raise notice 'ok   users cannot edit AI usage';
end $$;
reset role;
select pg_temp.check((select input_tokens from public.ai_usage where business_id = :'biz_a') = 1200, 'AI usage cannot be edited or deleted by users');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) from public.ai_usage) = 0, 'B cannot see A''s AI usage');
do $$ begin
  insert into public.ai_usage (business_id, model) values (current_setting('test.biz_a')::uuid, 'x');
  raise exception 'FAIL: B logged usage against A';
exception when insufficient_privilege then
  raise notice 'ok   B cannot log AI usage against A''s business';
end $$;
reset role;
select pg_temp.check((select ai_enabled from public.businesses where id = :'biz_a'), 'AI reading is on by default');

-- 11. Expenses -------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
-- Confirming a receipt puts it in the ledger; editing it updates the row.
update public.documents set status = 'confirmed', confirmed =
  '{"document_kind":"receipt","vendor":"GoDaddy","document_date":"2026-10-29","category":"Software & subscriptions","currency":"CAD","subtotal_cents":5647,"gst_cents":282,"hst_cents":null,"pst_cents":396,"qst_cents":null,"tip_cents":null,"total_cents":6325,"description":"","payment_method":"","notes":""}'
  where id = :'doc_a';
select pg_temp.check((select total_cents from public.expenses where document_id = :'doc_a') = 6325, 'a confirmed receipt appears in the ledger');
update public.documents set confirmed = jsonb_set(confirmed, '{total_cents}', '7000') where id = :'doc_a';
select pg_temp.check((select total_cents from public.expenses where document_id = :'doc_a') = 7000, 'editing the receipt updates the ledger');

-- Document rows can't be changed or removed directly, or faked.
update public.expenses set total_cents = 1 where document_id = :'doc_a';
delete from public.expenses where document_id = :'doc_a';
select pg_temp.check((select total_cents from public.expenses where document_id = :'doc_a') = 7000, 'ledger rows from documents cannot be edited or deleted directly');
do $$ begin
  insert into public.expenses (business_id, document_id, source, expense_date, vendor, category, total_cents)
    select business_id, id, 'document', '2026-01-01', 'Fake', 'Other', 1 from public.documents limit 1;
  raise exception 'FAIL: inserted a document-linked expense';
exception when insufficient_privilege or unique_violation then
  raise notice 'ok   users cannot write document-linked expenses';
end $$;

-- Manual rows: A can add, edit and delete its own.
insert into public.expenses (business_id, source, expense_date, vendor, category, gst_cents, total_cents)
  values (:'biz_a', 'manual', '2026-11-02', 'Staples', 'Office supplies', 100, 2100) returning id as exp_a \gset
update public.expenses set business_id = :'biz_b', total_cents = 2200 where id = :'exp_a';
select pg_temp.check((select business_id = :'biz_a' and total_cents = 2200 from public.expenses where id = :'exp_a'), 'manual expense editable but cannot move business');

-- B cannot see, change, delete or add to A's ledger.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) from public.expenses) = 0, 'B cannot see A''s expenses');
update public.expenses set total_cents = 1 where id = :'exp_a';
delete from public.expenses where id = :'exp_a';
do $$ begin
  insert into public.expenses (business_id, source, expense_date, vendor, category, total_cents)
    values (current_setting('test.biz_a')::uuid, 'manual', '2026-01-01', 'Evil', 'Other', 1);
  raise exception 'FAIL: B added an expense to A';
exception when insufficient_privilege then
  raise notice 'ok   B cannot add expenses to A''s business';
end $$;
reset role;
select pg_temp.check((select total_cents from public.expenses where id = :'exp_a') = 2200, 'B cannot edit or delete A''s expenses');

-- Un-confirming or turning it into a sales invoice removes it; deleting the document removes it.
update public.documents set confirmed = jsonb_set(confirmed, '{document_kind}', '"sales_invoice"') where id = :'doc_a';
select pg_temp.check((select count(*) from public.expenses where document_id = :'doc_a') = 0, 'a sales invoice is not an expense');
update public.documents set confirmed = jsonb_set(confirmed, '{document_kind}', '"receipt"') where id = :'doc_a';
delete from public.documents where id = :'doc_a';
select pg_temp.check((select count(*) from public.expenses where document_id = :'doc_a') = 0, 'deleting the document removes its ledger row');

\echo 'ALL DATABASE TESTS PASSED'
