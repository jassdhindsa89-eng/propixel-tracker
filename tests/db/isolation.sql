-- Business isolation tests. Any failed check raises an exception and the
-- runner (tests/db/run.sh) exits non-zero.
\set ON_ERROR_STOP on

-- Helpers -------------------------------------------------------------
create or replace function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  -- A session that passed two-step sign-in, as the app's pages require.
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'aal', 'aal2')::text, false);
  execute 'set role authenticated';
end $$;

create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FAIL: %', what; end if;
  raise notice 'ok   %', what;
end $$;

-- New functions are not executable by PUBLIC. The tests call these after
-- set role authenticated, so that role needs an explicit grant.
grant execute on function pg_temp.act_as(uuid) to authenticated;
grant execute on function pg_temp.check(boolean, text) to authenticated, anon;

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
-- Signing up creates an approved account (tests/db/admin.sql covers the rest).
insert into auth.users (id) values
  ('00000000-0000-0000-0000-00000000000a'),
  ('00000000-0000-0000-0000-00000000000b'),
  ('00000000-0000-0000-0000-00000000000c');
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
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","aal":"aal2"}', false);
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

-- 12. Clients and invoices ------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
insert into public.clients (business_id, name, province) values (:'biz_a', 'Acme Dental', 'BC') returning id as client_a \gset
select set_config('test.client_a', :'client_a', false);
select public.save_invoice(:'biz_a', null, :'client_a', 'INV-1001', '2026-11-01', '2026-12-01', '',
  '[{"description":"Managed IT, November","quantity":"1","unit_price_cents":100000,"pst_applies":false},
    {"description":"Switch","quantity":"2","unit_price_cents":25000,"pst_applies":true}]') as inv_a \gset
-- BC: GST 5% on 1,500.00 = 75.00; PST 7% only on the 500.00 switch line = 35.00.
select pg_temp.check((select subtotal_cents = 150000 and gst_cents = 7500 and pst_cents = 3500 and total_cents = 161000 from public.invoices where id = :'inv_a'),
  'invoice totals and tax come from tax_rates, PST only on taxable lines');
select pg_temp.check((select count(*) from public.invoice_lines where invoice_id = :'inv_a') = 2, 'invoice lines saved');

-- Ontario client: HST 13% instead of GST + PST.
insert into public.clients (business_id, name, province) values (:'biz_a', 'Toronto Co', 'ON') returning id as client_on \gset
select public.save_invoice(:'biz_a', null, :'client_on', 'INV-1002', '2026-11-02', '2026-12-02', '', '[{"description":"Consulting","quantity":"2.5","unit_price_cents":10000}]') as inv_on \gset
select pg_temp.check((select subtotal_cents = 25000 and hst_cents = 3250 and gst_cents = 0 and pst_cents = 0 and total_cents = 28250 from public.invoices where id = :'inv_on'),
  'an Ontario client is charged HST');

-- Users cannot write invoices directly or fake totals.
do $$ begin
  update public.invoices set total_cents = 1;
  if exists (select 1 from public.invoices where total_cents = 1) then raise exception 'FAIL: edited totals directly'; end if;
  raise notice 'ok   invoice totals cannot be edited directly';
exception when insufficient_privilege then
  raise notice 'ok   invoice totals cannot be edited directly';
end $$;
do $$ begin
  insert into public.invoice_lines (business_id, invoice_id, position, description, quantity, unit_price_cents, amount_cents)
    select business_id, id, 9, 'x', 1, 1, 999999 from public.invoices limit 1;
  raise exception 'FAIL: inserted an invoice line directly';
exception when insufficient_privilege then
  raise notice 'ok   invoice lines cannot be written directly';
end $$;

-- Sent invoices are locked; payments only on sent invoices.
do $$ begin
  insert into public.invoice_payments (business_id, invoice_id, paid_on, amount_cents)
    select business_id, id, '2026-11-15', 100 from public.invoices where invoice_number = 'INV-1001';
  raise exception 'FAIL: paid a draft';
exception when insufficient_privilege then
  raise notice 'ok   a draft cannot take payments';
end $$;
select public.set_invoice_status(:'inv_a', 'send');
do $$ begin
  perform public.save_invoice(current_setting('test.biz_a')::uuid, (select id from public.invoices where invoice_number = 'INV-1001'),
    (select client_id from public.invoices where invoice_number = 'INV-1001'), 'INV-1001', '2026-11-01', '2026-12-01', '', '[{"description":"x","quantity":"1","unit_price_cents":1}]');
  raise exception 'FAIL: edited a sent invoice';
exception when insufficient_privilege then
  raise notice 'ok   a sent invoice cannot be edited';
end $$;
insert into public.invoice_payments (business_id, invoice_id, paid_on, amount_cents) values (:'biz_a', :'inv_a', '2026-11-20', 61000);
select pg_temp.check((select balance_cents from public.invoice_balances where invoice_id = :'inv_a') = 100000, 'balance owing is total less payments');
do $$ begin
  insert into public.invoices (business_id, client_id, invoice_number, issue_date, due_date, province) values
    (current_setting('test.biz_a')::uuid, gen_random_uuid(), 'X', '2026-01-01', '2026-01-01', 'BC');
  raise exception 'FAIL: inserted an invoice directly';
exception when insufficient_privilege then
  raise notice 'ok   invoices are created only through save_invoice';
end $$;

-- B cannot see A's clients, invoices, lines or payments, or use them.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) from public.clients) + (select count(*) from public.invoices) + (select count(*) from public.invoice_lines)
  + (select count(*) from public.invoice_payments) + (select count(*) from public.invoice_balances) = 0, 'B cannot see A''s clients, invoices or payments');
do $$ begin
  perform public.save_invoice(current_setting('test.biz_a')::uuid, null, gen_random_uuid(), 'EVIL', '2026-01-01', '2026-01-31', '', '[{"description":"x","quantity":"1","unit_price_cents":1}]');
  raise exception 'FAIL: B created an invoice in A';
exception when insufficient_privilege then
  raise notice 'ok   B cannot create invoices in A''s business';
end $$;
do $$ begin
  perform public.set_invoice_status((select id from public.invoices limit 1), 'void');
  perform public.set_invoice_status(gen_random_uuid(), 'void');
  raise exception 'FAIL: B changed an invoice status';
exception when insufficient_privilege then
  raise notice 'ok   B cannot void A''s invoices';
end $$;
-- B's own business cannot invoice A's client.
select public.create_business('B Two', 'corporation', 'BC') as biz_b2 \gset
do $$ begin
  perform public.save_invoice((select id from public.businesses where name = 'B Two'), null,
    current_setting('test.client_a')::uuid, 'X1', '2026-01-01', '2026-01-31', '', '[{"description":"x","quantity":"1","unit_price_cents":1}]');
  raise exception 'FAIL: used a client from another business';
exception when foreign_key_violation then
  raise notice 'ok   an invoice cannot use another business''s client';
end $$;
select set_config('test.inv_a', :'inv_a', false);
do $$ begin
  insert into public.invoice_payments (business_id, invoice_id, paid_on, amount_cents)
    values (current_setting('test.biz_a')::uuid, current_setting('test.inv_a')::uuid, '2026-11-30', 1);
  raise exception 'FAIL: B recorded a payment on A''s invoice';
exception when insufficient_privilege then
  raise notice 'ok   B cannot record payments on A''s invoices';
end $$;
reset role;

-- 13. Invoice email log ------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
insert into public.invoice_emails (business_id, invoice_id, sent_to, subject)
  values (:'biz_a', :'inv_a', 'client@example.com', 'Invoice INV-1001');
select pg_temp.check((select count(*) from public.invoice_emails) = 1, 'A can log an invoice email');
do $$ begin
  update public.invoice_emails set sent_to = 'x@example.com';
  raise exception 'FAIL: edited the email log';
exception when insufficient_privilege then
  raise notice 'ok   the email log cannot be edited';
end $$;
do $$ begin
  delete from public.invoice_emails;
  raise exception 'FAIL: deleted from the email log';
exception when insufficient_privilege then
  raise notice 'ok   the email log cannot be deleted';
end $$;
select pg_temp.check((select count(*) from public.invoice_emails where sent_to = 'client@example.com') = 1, 'the email log cannot be edited or deleted');
do $$ begin
  insert into public.invoice_emails (business_id, invoice_id, sent_to, subject, created_by)
    values (current_setting('test.biz_a')::uuid, current_setting('test.inv_a')::uuid, 'a@b.co', 'x', '00000000-0000-0000-0000-00000000000b');
  raise exception 'FAIL: logged an email as someone else';
exception when insufficient_privilege then
  raise notice 'ok   an email cannot be logged as another user';
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) from public.invoice_emails) = 0, 'B cannot see A''s email log');
do $$ begin
  insert into public.invoice_emails (business_id, invoice_id, sent_to, subject)
    values (current_setting('test.biz_a')::uuid, current_setting('test.inv_a')::uuid, 'a@b.co', 'x');
  raise exception 'FAIL: B logged an email on A''s invoice';
exception when insufficient_privilege then
  raise notice 'ok   B cannot log emails on A''s invoices';
end $$;
do $$ begin
  insert into public.invoice_emails (business_id, invoice_id, sent_to, subject)
    values ((select id from public.businesses where name = 'B Two'), current_setting('test.inv_a')::uuid, 'a@b.co', 'x');
  raise exception 'FAIL: logged an email against another business''s invoice';
exception when foreign_key_violation then
  raise notice 'ok   an email log cannot point at another business''s invoice';
end $$;
reset role;

-- 14. Invoice design ---------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
update public.businesses set brand_color = '#0d2a6e', accent_color = '#04a9f9', tagline = 'IT that works',
  logo_data_url = 'data:image/png;base64,iVBORw0KGgo=' where id = :'biz_a';
select pg_temp.check((select brand_color from public.businesses where id = :'biz_a') = '#0d2a6e', 'A can set its invoice design');
do $$ begin
  update public.businesses set brand_color = 'red' where id = current_setting('test.biz_a')::uuid;
  raise exception 'FAIL: saved a colour that is not #rrggbb';
exception when check_violation then
  raise notice 'ok   brand colours must be #rrggbb';
end $$;
do $$ begin
  update public.businesses set logo_data_url = 'data:text/html;base64,PHNjcmlwdD4=' where id = current_setting('test.biz_a')::uuid;
  raise exception 'FAIL: saved a logo that is not a PNG or JPEG';
exception when check_violation then
  raise notice 'ok   the logo must be a PNG or JPEG data URL';
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
update public.businesses set tagline = 'hijacked', logo_data_url = '' where id = :'biz_a';
reset role;
select pg_temp.check((select tagline from public.businesses where id = :'biz_a') = 'IT that works', 'B cannot change A''s invoice design');


-- 15. Online payment links ----------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
insert into public.invoice_pay_links (business_id, invoice_id, link_id, url, amount_cents)
  values (:'biz_a', :'inv_a', 'plink_a1', 'https://buy.stripe.com/test_a1', 100000);
select pg_temp.check((select count(*) from public.invoice_pay_links where active) = 1, 'A can add a pay link');
update public.invoice_pay_links set active = false where link_id = 'plink_a1';
select pg_temp.check((select count(*) from public.invoice_pay_links where active) = 0, 'A can switch a pay link off');
do $$ begin
  update public.invoice_pay_links set active = true where link_id = 'plink_a1';
  raise exception 'FAIL: switched a pay link back on';
exception when insufficient_privilege then
  raise notice 'ok   a pay link cannot be switched back on';
end $$;
do $$ begin
  update public.invoice_pay_links set url = 'https://evil.example/pay';
  raise exception 'FAIL: changed a pay link url';
exception when insufficient_privilege then
  raise notice 'ok   pay link urls cannot be changed';
end $$;
do $$ begin
  insert into public.invoice_pay_links (business_id, invoice_id, link_id, url, amount_cents)
    values (current_setting('test.biz_a')::uuid, current_setting('test.inv_a')::uuid, 'plink_x', 'javascript:alert(1)', 100);
  raise exception 'FAIL: saved a non-https pay link';
exception when check_violation then
  raise notice 'ok   pay links must be https';
end $$;
insert into public.invoice_payments (business_id, invoice_id, paid_on, amount_cents, method, external_id)
  values (:'biz_a', :'inv_a', '2026-12-01', 1000, 'Card (Stripe)', 'cs_test_1');
do $$ begin
  insert into public.invoice_payments (business_id, invoice_id, paid_on, amount_cents, method, external_id)
    values (current_setting('test.biz_a')::uuid, current_setting('test.inv_a')::uuid, '2026-12-01', 1000, 'Card (Stripe)', 'cs_test_1');
  raise exception 'FAIL: recorded the same Stripe payment twice';
exception when unique_violation then
  raise notice 'ok   a Stripe payment is recorded only once';
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) from public.invoice_pay_links) = 0, 'B cannot see A''s pay links');
update public.invoice_pay_links set active = false;
do $$ begin
  insert into public.invoice_pay_links (business_id, invoice_id, link_id, url, amount_cents)
    values (current_setting('test.biz_a')::uuid, current_setting('test.inv_a')::uuid, 'plink_b', 'https://buy.stripe.com/b', 100);
  raise exception 'FAIL: B added a pay link to A''s invoice';
exception when insufficient_privilege then
  raise notice 'ok   B cannot add pay links to A''s invoices';
end $$;
reset role;

-- 16. Grants: anon and authenticated stay least-privilege -------------------
-- The shim turns on Supabase's default privileges before the migrations run.
-- Applying the harden migration a second time must leave the same result.
\ir ../../supabase/migrations/20261222000000_harden_grants.sql

do $$
declare
  leaked text;
begin
  select string_agg(format('%s %s', c.relname, p.priv), ', ' order by c.relname, p.priv)
    into leaked
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) as p(priv)
  where n.nspname = 'public'
    and c.relkind in ('r', 'v', 'p')
    and has_table_privilege('anon', c.oid, p.priv);
  if leaked is not null then
    raise exception 'FAIL: anon has table privileges: %', leaked;
  end if;
  raise notice 'ok   anon has no privileges on public tables or views';
end $$;

do $$
declare
  leaked text;
begin
  select string_agg(format('%s.%s %s', c.relname, a.attname, p.priv), ', ' order by c.relname, a.attname, p.priv)
    into leaked
  from pg_attribute a
  join pg_class c on c.oid = a.attrelid
  join pg_namespace n on n.oid = c.relnamespace
  cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('REFERENCES')) as p(priv)
  where n.nspname = 'public'
    and c.relkind in ('r', 'v')
    and a.attnum > 0 and not a.attisdropped
    and has_column_privilege('anon', a.attrelid, a.attnum, p.priv);
  if leaked is not null then
    raise exception 'FAIL: anon has column privileges: %', leaked;
  end if;
  raise notice 'ok   anon has no column privileges on public tables or views';
end $$;

do $$
declare
  leaked text;
begin
  -- The one exception: the two pre-sign-in lockout functions. They accept
  -- only SHA-256 hex hashes and return only {locked, retry_after_seconds}.
  select string_agg(p.oid::regprocedure::text, ', ' order by p.proname) into leaked
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'EXECUTE')
    and p.oid not in (
      'public.login_lockout_status(text, text)'::regprocedure,
      'public.record_login_failure(text, text)'::regprocedure
    );
  if leaked is not null then
    raise exception 'FAIL: anon can execute: %', leaked;
  end if;
  if not has_function_privilege('anon', 'public.login_lockout_status(text, text)', 'EXECUTE')
     or not has_function_privilege('anon', 'public.record_login_failure(text, text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.login_lockout_status(text, text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.record_login_failure(text, text)', 'EXECUTE') then
    raise exception 'FAIL: the lockout functions should be executable by anon only';
  end if;
  if (
    select count(*) from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
      and p.proname in ('login_lockout_status', 'record_login_failure', 'clear_login_lockout',
                        'previous_login_location', 'record_login_event')
      and 'search_path=""' = any (p.proconfig)
  ) <> 5 then
    raise exception 'FAIL: expected 5 security definer sign-in functions with an empty search_path';
  end if;
  if (
    select count(*) from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
      and p.proname in ('create_business', 'documents_to_expense', 'is_member', 'is_owner', 'save_invoice', 'set_invoice_status')
  ) <> 6 then
    raise exception 'FAIL: expected 6 security definer functions in public';
  end if;
  raise notice 'ok   anon can execute only the two lockout functions, no other public function';
end $$;

do $$
declare
  extra text;
  missing text;
begin
  create temporary table expected_fn (proname text) on commit drop;
  insert into expected_fn values
    ('is_member'), ('is_owner'), ('create_business'), ('tax_rate_on'),
    ('save_invoice'), ('set_invoice_status'),
    ('clear_login_lockout'), ('previous_login_location'), ('record_login_event'),
    -- The admin_* functions refuse anyone who is not an admin (tests/db/admin.sql).
    ('my_account_status'), ('is_platform_admin'),
    ('admin_overview'), ('admin_list_accounts'), ('admin_get_account'), ('admin_list_businesses'),
    ('admin_system_health'), ('admin_get_settings'), ('admin_list_activity'),
    ('admin_set_account_status'), ('admin_set_account_note'), ('admin_set_signup_mode');

  select string_agg(p.proname, ', ' order by p.proname) into extra
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and has_function_privilege('authenticated', p.oid, 'EXECUTE')
    and p.proname not in (select proname from expected_fn);
  select string_agg(proname, ', ' order by proname) into missing
  from expected_fn
  where not exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = expected_fn.proname
      and has_function_privilege('authenticated', p.oid, 'EXECUTE')
  );
  if extra is not null or missing is not null then
    raise exception 'FAIL: authenticated function grants extra [%] missing [%]', extra, missing;
  end if;
  if has_function_privilege('authenticated', 'public.documents_to_expense()', 'EXECUTE')
     or has_function_privilege('anon', 'public.documents_to_expense()', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.businesses_guard()', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.documents_guard()', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.expenses_guard()', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.mileage_trips_guard()', 'EXECUTE')
     or has_function_privilege('anon', 'public.mileage_trips_guard()', 'EXECUTE') then
    raise exception 'FAIL: a trigger function is executable by anon or authenticated';
  end if;
  raise notice 'ok   authenticated can execute only the functions the schema grants';
end $$;

do $$
declare
  extra text;
  missing text;
begin
  create temporary table expected_grant (relname text, priv text) on commit drop;
  insert into expected_grant values
    ('businesses', 'SELECT'), ('businesses', 'UPDATE'), ('businesses', 'DELETE'),
    ('business_members', 'SELECT'), ('business_members', 'INSERT'), ('business_members', 'UPDATE'), ('business_members', 'DELETE'),
    ('tax_rates', 'SELECT'),
    ('documents', 'SELECT'), ('documents', 'INSERT'), ('documents', 'UPDATE'), ('documents', 'DELETE'),
    ('ai_usage', 'SELECT'), ('ai_usage', 'INSERT'),
    ('expenses', 'SELECT'), ('expenses', 'INSERT'), ('expenses', 'UPDATE'), ('expenses', 'DELETE'),
    ('clients', 'SELECT'), ('clients', 'INSERT'), ('clients', 'UPDATE'), ('clients', 'DELETE'),
    ('invoices', 'SELECT'),
    ('invoice_lines', 'SELECT'),
    ('invoice_payments', 'SELECT'), ('invoice_payments', 'INSERT'), ('invoice_payments', 'DELETE'),
    ('invoice_emails', 'SELECT'), ('invoice_emails', 'INSERT'),
    ('invoice_pay_links', 'SELECT'), ('invoice_pay_links', 'INSERT'),
    ('invoice_balances', 'SELECT'),
    ('mileage_trips', 'SELECT'), ('mileage_trips', 'INSERT'), ('mileage_trips', 'UPDATE'), ('mileage_trips', 'DELETE');

  select string_agg(format('%s %s', relname, priv), ', ' order by relname, priv) into extra
  from (
    select c.relname, p.priv
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) as p(priv)
    where n.nspname = 'public' and c.relkind in ('r', 'v', 'p')
      and has_table_privilege('authenticated', c.oid, p.priv)
    except
    select relname, priv from expected_grant
  ) d;
  select string_agg(format('%s %s', relname, priv), ', ' order by relname, priv) into missing
  from (
    select relname, priv from expected_grant
    except
    select c.relname, p.priv
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) as p(priv)
    where n.nspname = 'public' and c.relkind in ('r', 'v', 'p')
      and has_table_privilege('authenticated', c.oid, p.priv)
  ) d;
  if extra is not null or missing is not null then
    raise exception 'FAIL: authenticated table grants extra [%] missing [%]', extra, missing;
  end if;
  raise notice 'ok   authenticated has exactly the table and view privileges the schema grants';
end $$;

select pg_temp.check(
  has_table_privilege('authenticated', 'public.invoices', 'SELECT')
  and not has_table_privilege('authenticated', 'public.invoices', 'INSERT')
  and not has_table_privilege('authenticated', 'public.invoices', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.invoices', 'DELETE')
  and has_table_privilege('authenticated', 'public.invoice_lines', 'SELECT')
  and not has_table_privilege('authenticated', 'public.invoice_lines', 'INSERT')
  and not has_table_privilege('authenticated', 'public.invoice_lines', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.invoice_lines', 'DELETE')
  and has_table_privilege('authenticated', 'public.tax_rates', 'SELECT')
  and not has_table_privilege('authenticated', 'public.tax_rates', 'INSERT')
  and not has_table_privilege('authenticated', 'public.tax_rates', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.tax_rates', 'DELETE')
  and has_table_privilege('authenticated', 'public.invoice_balances', 'SELECT')
  and not has_table_privilege('authenticated', 'public.invoice_balances', 'INSERT')
  and not has_table_privilege('authenticated', 'public.invoice_balances', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.invoice_balances', 'DELETE')
  and not has_table_privilege('anon', 'public.invoice_balances', 'SELECT')
  and not has_table_privilege('anon', 'public.invoice_balances', 'INSERT')
  and not has_table_privilege('anon', 'public.invoice_balances', 'UPDATE')
  and not has_table_privilege('anon', 'public.invoices', 'SELECT')
  and not has_table_privilege('anon', 'public.tax_rates', 'SELECT'),
  'invoices, lines, tax rates and balances keep their restricted grants'
);

select pg_temp.check(
  has_column_privilege('authenticated', 'public.invoice_pay_links', 'active', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.invoice_pay_links', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.invoice_pay_links', 'DELETE')
  and not has_table_privilege('anon', 'public.invoice_pay_links', 'SELECT')
  and not has_table_privilege('anon', 'public.invoice_pay_links', 'UPDATE')
  and not exists (
    select 1
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
    where c.relname = 'invoice_pay_links' and c.relnamespace = 'public'::regnamespace
      and a.attnum > 0 and not a.attisdropped and a.attname <> 'active'
      and has_column_privilege('authenticated', a.attrelid, a.attnum, 'UPDATE')
  ),
  'authenticated can update only invoice_pay_links.active'
);

do $$
declare
  leaked text;
begin
  select string_agg(format('%s %s', c.relname, p.priv), ', ' order by c.relname, p.priv) into leaked
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  cross join (values ('USAGE'), ('SELECT'), ('UPDATE')) as p(priv)
  where n.nspname = 'public' and c.relkind = 'S'
    and (
      has_sequence_privilege('anon', c.oid, p.priv)
      or has_sequence_privilege('authenticated', c.oid, p.priv)
    );
  if leaked is not null then
    raise exception 'FAIL: sequence privileges: %', leaked;
  end if;
  raise notice 'ok   anon and authenticated have no privileges on public sequences';
end $$;

-- A table created after the migration must not pick the old defaults back up.
create table public._grant_probe (id int);
create view public._grant_probe_v as select 1 as n;
create sequence public._grant_probe_seq;
create function public._grant_probe_fn() returns integer language sql as $$ select 1 $$;
select pg_temp.check(
  not has_table_privilege('anon', 'public._grant_probe', 'SELECT')
  and not has_table_privilege('anon', 'public._grant_probe', 'INSERT')
  and not has_table_privilege('anon', 'public._grant_probe', 'UPDATE')
  and not has_table_privilege('anon', 'public._grant_probe', 'DELETE')
  and not has_table_privilege('authenticated', 'public._grant_probe', 'SELECT')
  and not has_table_privilege('authenticated', 'public._grant_probe', 'INSERT')
  and not has_table_privilege('authenticated', 'public._grant_probe', 'UPDATE')
  and not has_table_privilege('authenticated', 'public._grant_probe', 'DELETE')
  and not has_table_privilege('anon', 'public._grant_probe_v', 'SELECT')
  and not has_table_privilege('authenticated', 'public._grant_probe_v', 'SELECT')
  and not has_sequence_privilege('anon', 'public._grant_probe_seq', 'USAGE')
  and not has_sequence_privilege('authenticated', 'public._grant_probe_seq', 'USAGE')
  and not has_function_privilege('anon', 'public._grant_probe_fn()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public._grant_probe_fn()', 'EXECUTE'),
  'new public tables, views, sequences and functions are not granted to anon or authenticated'
);
drop function public._grant_probe_fn();
drop sequence public._grant_probe_seq;
drop view public._grant_probe_v;
drop table public._grant_probe;

-- Privilege checks above read the catalog. These try the calls, because a
-- grant with no policy fails differently from a missing grant.
set role anon;
do $$ begin
  perform 1 from public.invoice_balances;
  raise exception 'FAIL: anon read invoice_balances';
exception when insufficient_privilege then
  raise notice 'ok   anon cannot read invoice_balances';
end $$;
do $$ begin
  perform 1 from public.invoices;
  raise exception 'FAIL: anon read invoices';
exception when insufficient_privilege then
  raise notice 'ok   anon cannot read invoices';
end $$;
do $$ begin
  perform 1 from public.invoice_lines;
  raise exception 'FAIL: anon read invoice_lines';
exception when insufficient_privilege then
  raise notice 'ok   anon cannot read invoice_lines';
end $$;
do $$ begin
  perform 1 from public.tax_rates;
  raise exception 'FAIL: anon read tax_rates';
exception when insufficient_privilege then
  raise notice 'ok   anon cannot read tax_rates';
end $$;
do $$ begin
  perform 1 from public.invoice_pay_links;
  raise exception 'FAIL: anon read invoice_pay_links';
exception when insufficient_privilege then
  raise notice 'ok   anon cannot read invoice_pay_links';
end $$;
do $$ begin
  perform public.is_member('00000000-0000-0000-0000-000000000000');
  raise exception 'FAIL: anon executed is_member';
exception when insufficient_privilege then
  raise notice 'ok   anon cannot execute is_member';
end $$;
do $$ begin
  perform public.is_owner('00000000-0000-0000-0000-000000000000');
  raise exception 'FAIL: anon executed is_owner';
exception when insufficient_privilege then
  raise notice 'ok   anon cannot execute is_owner';
end $$;
do $$ begin
  perform public.create_business('Ghost', 'corporation', 'BC');
  raise exception 'FAIL: anon executed create_business';
exception when insufficient_privilege then
  raise notice 'ok   anon cannot execute create_business';
end $$;
do $$ begin
  perform public.save_invoice(null, null, null, 'X', '2026-01-01', '2026-01-02', '', '[]'::jsonb);
  raise exception 'FAIL: anon executed save_invoice';
exception when insufficient_privilege then
  raise notice 'ok   anon cannot execute save_invoice';
end $$;
do $$ begin
  perform public.set_invoice_status('00000000-0000-0000-0000-000000000000', 'void');
  raise exception 'FAIL: anon executed set_invoice_status';
exception when insufficient_privilege then
  raise notice 'ok   anon cannot execute set_invoice_status';
end $$;
do $$ begin
  perform public.documents_to_expense();
  raise exception 'FAIL: anon executed documents_to_expense';
exception when insufficient_privilege then
  raise notice 'ok   anon cannot execute documents_to_expense';
end $$;
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
do $$ begin
  update public.invoices set notes = notes;
  raise exception 'FAIL: authenticated updated invoices';
exception when insufficient_privilege then
  raise notice 'ok   authenticated cannot update invoices';
end $$;
do $$ begin
  delete from public.invoices;
  raise exception 'FAIL: authenticated deleted invoices';
exception when insufficient_privilege then
  raise notice 'ok   authenticated cannot delete invoices';
end $$;
do $$ begin
  update public.invoice_lines set description = description;
  raise exception 'FAIL: authenticated updated invoice_lines';
exception when insufficient_privilege then
  raise notice 'ok   authenticated cannot update invoice lines';
end $$;
do $$ begin
  delete from public.invoice_lines;
  raise exception 'FAIL: authenticated deleted invoice_lines';
exception when insufficient_privilege then
  raise notice 'ok   authenticated cannot delete invoice lines';
end $$;
do $$ begin
  update public.tax_rates set gst = gst;
  raise exception 'FAIL: authenticated updated tax_rates';
exception when insufficient_privilege then
  raise notice 'ok   authenticated cannot update tax rates';
end $$;
do $$ begin
  delete from public.tax_rates;
  raise exception 'FAIL: authenticated deleted tax_rates';
exception when insufficient_privilege then
  raise notice 'ok   authenticated cannot delete tax rates';
end $$;
do $$ begin
  update public.invoice_pay_links set url = 'https://evil.example/pay';
  raise exception 'FAIL: authenticated changed a pay link url';
exception when insufficient_privilege then
  raise notice 'ok   authenticated cannot update pay link columns other than active';
end $$;
do $$ begin
  delete from public.invoice_pay_links;
  raise exception 'FAIL: authenticated deleted a pay link';
exception when insufficient_privilege then
  raise notice 'ok   authenticated cannot delete pay links';
end $$;
do $$ begin
  perform public.documents_to_expense();
  raise exception 'FAIL: authenticated executed documents_to_expense';
exception when insufficient_privilege then
  raise notice 'ok   authenticated cannot execute documents_to_expense';
end $$;
-- Switching a link off is still allowed, and only that column.
update public.invoice_pay_links set active = false where link_id = 'plink_a1';
select pg_temp.check(
  (select not active from public.invoice_pay_links where link_id = 'plink_a1'),
  'authenticated can still switch a pay link off'
);
reset role;

-- 17. Mileage logbook --------------------------------------------------------
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
insert into public.mileage_trips (
  business_id, trip_date, start_location, end_location, purpose, distance_km, is_round_trip, province_code, user_id
) values (
  :'biz_a', '2026-06-02', 'Shop', 'Client site', 'On-site support', 120, true, 'BC',
  '00000000-0000-0000-0000-00000000000b'
) returning id as trip_a \gset
select pg_temp.check(
  (select user_id = '00000000-0000-0000-0000-00000000000a' and distance_km = 120 and is_round_trip from public.mileage_trips where id = :'trip_a'),
  'a trip is stamped with the signed-in user, not the user id sent in'
);

update public.mileage_trips set business_id = :'biz_b', purpose = 'Bank / accountant', distance_km = 80 where id = :'trip_a';
select pg_temp.check(
  (select business_id = :'biz_a' and purpose = 'Bank / accountant' and distance_km = 80 from public.mileage_trips where id = :'trip_a'),
  'a trip can be edited but cannot move to another business'
);

insert into public.clients (business_id, name) values (:'biz_a', 'Mileage Client') returning id as mile_client \gset
update public.mileage_trips set client_id = :'mile_client' where id = :'trip_a';
select pg_temp.check((select client_id = :'mile_client' from public.mileage_trips where id = :'trip_a'), 'a trip can link a client of the same business');
delete from public.clients where id = :'mile_client';
select pg_temp.check((select client_id is null from public.mileage_trips where id = :'trip_a'), 'deleting a client clears the trip link');

do $$ begin
  insert into public.mileage_trips (business_id, trip_date, start_location, end_location, purpose, distance_km)
    values (current_setting('test.biz_a')::uuid, '2026-01-01', 'A', 'B', '   ', 10);
  raise exception 'FAIL: saved a trip with no purpose';
exception when check_violation then
  raise notice 'ok   a trip needs a business purpose';
end $$;
do $$ begin
  insert into public.mileage_trips (business_id, trip_date, start_location, end_location, purpose, distance_km)
    values (current_setting('test.biz_a')::uuid, '2026-01-01', 'A', 'B', 'Visit', 0);
  raise exception 'FAIL: saved a zero-kilometre trip';
exception when check_violation then
  raise notice 'ok   distance has to be more than 0';
end $$;
do $$ begin
  insert into public.mileage_trips (business_id, trip_date, start_location, end_location, purpose, distance_km, odometer_start, odometer_end)
    values (current_setting('test.biz_a')::uuid, '2026-01-01', 'A', 'B', 'Visit', 10, 100, 100);
  raise exception 'FAIL: saved an odometer that did not move';
exception when check_violation then
  raise notice 'ok   odometer end has to be higher than the start';
end $$;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
insert into public.clients (business_id, name) values (:'biz_b', 'Other Client') returning id as mile_client_b \gset
select set_config('test.mile_client_b', :'mile_client_b', false);
select pg_temp.check((select count(*) from public.mileage_trips) = 0, 'B cannot see A''s trips');
update public.mileage_trips set purpose = 'hijacked' where id = :'trip_a';
delete from public.mileage_trips where id = :'trip_a';
do $$ begin
  insert into public.mileage_trips (business_id, trip_date, start_location, end_location, purpose, distance_km)
    values (current_setting('test.biz_a')::uuid, '2026-01-01', 'A', 'B', 'Evil', 5);
  raise exception 'FAIL: B added a trip to A';
exception when insufficient_privilege then
  raise notice 'ok   B cannot add trips to A''s business';
end $$;
reset role;
select pg_temp.check(
  (select purpose = 'Bank / accountant' and distance_km = 80 from public.mileage_trips where id = :'trip_a'),
  'B cannot edit or delete A''s trips'
);

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
do $$ begin
  insert into public.mileage_trips (business_id, trip_date, start_location, end_location, purpose, distance_km, client_id)
    values (current_setting('test.biz_a')::uuid, '2026-02-01', 'A', 'B', 'Visit', 5, current_setting('test.mile_client_b')::uuid);
  raise exception 'FAIL: linked a client from another business';
exception when foreign_key_violation then
  raise notice 'ok   a trip cannot use another business''s client';
end $$;

-- A member of A's business can read and add trips.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select count(*) from public.mileage_trips where id = :'trip_a') = 1, 'a member can read the business mileage log');
insert into public.mileage_trips (business_id, trip_date, start_location, end_location, purpose, distance_km, province_code)
  values (:'biz_a', '2026-07-01', 'Yard', 'Supplier', 'Supplies / errand', 12.5, 'YT');
select pg_temp.check((select count(*) from public.mileage_trips) = 2, 'a member can add a trip');

set role anon;
do $$ begin
  perform 1 from public.mileage_trips;
  raise exception 'FAIL: anon read mileage_trips';
exception when insufficient_privilege then
  raise notice 'ok   anon cannot read mileage trips';
end $$;
reset role;

-- 18. Sign-in security -------------------------------------------------------
reset role;
select encode(sha256(convert_to('a@example.com', 'UTF8')), 'hex') as email_a,
       encode(sha256(convert_to('b@example.com', 'UTF8')), 'hex') as email_b,
       encode(sha256(convert_to('203.0.113.7', 'UTF8')), 'hex') as ip_1,
       encode(sha256(convert_to('198.51.100.9', 'UTF8')), 'hex') as ip_2 \gset
select set_config('test.email_a', :'email_a', false), set_config('test.ip_1', :'ip_1', false);

select set_config('request.jwt.claims', '', false);
set role anon;
select pg_temp.check((select bool_and(not (public.record_login_failure(:'email_a', :'ip_1') ->> 'locked')::boolean) from generate_series(1, 4)),
  'four failed sign-ins do not lock');
select public.record_login_failure(:'email_a', :'ip_1') as fifth \gset
select pg_temp.check((:'fifth'::jsonb ->> 'locked')::boolean and (:'fifth'::jsonb ->> 'retry_after_seconds')::int between 890 and 900,
  'the fifth failed sign-in locks for 15 minutes');
select pg_temp.check((public.login_lockout_status(:'email_a', :'ip_1') ->> 'locked')::boolean, 'lockout status reports the lock');
select pg_temp.check(not (public.login_lockout_status(:'email_a', :'ip_2') ->> 'locked')::boolean, 'the lock applies only to that email and IP');
select pg_temp.check((select array_agg(k order by k) from jsonb_object_keys(public.login_lockout_status(:'email_a', :'ip_1')) k) = array['locked', 'retry_after_seconds'],
  'lockout functions return only locked and retry_after_seconds');
select public.record_login_failure(:'email_a', :'ip_2');
do $$ begin
  perform public.record_login_failure('a@example.com', current_setting('test.ip_1'));
  raise exception 'FAIL: accepted a plain email';
exception when invalid_parameter_value then
  raise notice 'ok   lockout functions accept only SHA-256 hex';
end $$;
do $$ begin
  perform public.login_lockout_status(upper(current_setting('test.email_a')), current_setting('test.ip_1'));
  raise exception 'FAIL: accepted a non-canonical hash';
exception when invalid_parameter_value then
  raise notice 'ok   lockout status rejects malformed hashes';
end $$;
do $$ begin
  perform 1 from public.auth_login_attempts;
  raise exception 'FAIL: anon read auth_login_attempts';
exception when insufficient_privilege then
  raise notice 'ok   anon cannot read auth_login_attempts';
end $$;
do $$ begin
  perform 1 from public.auth_login_events;
  raise exception 'FAIL: anon read auth_login_events';
exception when insufficient_privilege then
  raise notice 'ok   anon cannot read auth_login_events';
end $$;
do $$ begin
  perform public.clear_login_lockout();
  raise exception 'FAIL: anon cleared a lockout';
exception when insufficient_privilege then
  raise notice 'ok   anon cannot clear a lockout';
end $$;
do $$ begin
  perform public.record_login_event(null, 'allowed', 'CA', null, null, null, null, null, null, null);
  raise exception 'FAIL: anon recorded a login event';
exception when insufficient_privilege then
  raise notice 'ok   anon cannot record login events';
end $$;
do $$ begin
  perform * from public.previous_login_location();
  raise exception 'FAIL: anon read a previous login';
exception when insufficient_privilege then
  raise notice 'ok   anon cannot read previous logins';
end $$;
reset role;
select pg_temp.check((select failed_count = 5 from public.auth_login_attempts where email_hash = :'email_a' and ip_hash = :'ip_1'),
  'the failure counter is capped at the threshold');

-- An expired lock starts the count over.
update public.auth_login_attempts set locked_until = now() - interval '1 second', first_failed_at = now() - interval '16 minutes'
  where email_hash = :'email_a' and ip_hash = :'ip_1';
set role anon;
select pg_temp.check(not (public.login_lockout_status(:'email_a', :'ip_1') ->> 'locked')::boolean, 'the lock expires');
select pg_temp.check(not (public.record_login_failure(:'email_a', :'ip_1') ->> 'locked')::boolean, 'a failure after the lock expires is not locked');
reset role;
select pg_temp.check((select failed_count = 1 and locked_until is null from public.auth_login_attempts where email_hash = :'email_a' and ip_hash = :'ip_1'),
  'the count restarts after the lock expires');

-- Failures older than the window start the count over.
update public.auth_login_attempts set failed_count = 4, first_failed_at = now() - interval '16 minutes'
  where email_hash = :'email_a' and ip_hash = :'ip_1';
set role anon;
select pg_temp.check(not (public.record_login_failure(:'email_a', :'ip_1') ->> 'locked')::boolean, 'failures outside the 15-minute window do not lock');
reset role;
select pg_temp.check((select failed_count = 1 from public.auth_login_attempts where email_hash = :'email_a' and ip_hash = :'ip_1'),
  'the count restarts after the window');

-- Clearing after sign-in removes only the caller's own email.
insert into public.auth_login_attempts (email_hash, ip_hash, failed_count) values (:'email_b', :'ip_1', 3);
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000000b', 'email', 'B@Example.com ')::text, false);
set role authenticated;
select public.clear_login_lockout();
do $$ begin
  perform 1 from public.auth_login_attempts;
  raise exception 'FAIL: authenticated read auth_login_attempts';
exception when insufficient_privilege then
  raise notice 'ok   authenticated cannot read auth_login_attempts';
end $$;
reset role;
select pg_temp.check((select count(*) from public.auth_login_attempts where email_hash = :'email_b') = 0
  and (select count(*) from public.auth_login_attempts where email_hash = :'email_a') = 2,
  'clear_login_lockout clears only the signed-in user''s email');
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000000a', 'email', 'a@example.com')::text, false);
set role authenticated;
select public.clear_login_lockout();
reset role;
select pg_temp.check((select count(*) from public.auth_login_attempts where email_hash = :'email_a') = 0,
  'a successful sign-in clears that email''s lockout on every IP');

-- Login events are stamped with the caller and read back only by them.
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000000a', 'email', 'a@example.com')::text, false);
set role authenticated;
select public.record_login_event(:'ip_1', 'allowed', 'CA', 'BC', 'Vancouver', 49.28, -123.12, null, null, repeat('x', 2000));
select public.record_login_event(:'ip_2', 'blocked_impossible_travel', 'GB', 'ENG', 'London', 51.5, -0.12, 7580, 7580, 'ua');
select pg_temp.check((select country = 'CA' and city = 'Vancouver' from public.previous_login_location()),
  'the previous successful sign-in ignores blocked attempts');
do $$ begin
  perform public.record_login_event(null, 'blocked_lockout', 'CA', null, null, null, null, null, null, null);
  raise exception 'FAIL: recorded a blocked_lockout event from the app';
exception when invalid_parameter_value then
  raise notice 'ok   record_login_event accepts only post-sign-in outcomes';
end $$;
do $$ begin
  perform 1 from public.auth_login_events;
  raise exception 'FAIL: authenticated read auth_login_events';
exception when insufficient_privilege then
  raise notice 'ok   authenticated cannot read auth_login_events directly';
end $$;
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000000b', 'email', 'b@example.com')::text, false);
select pg_temp.check((select count(*) from public.previous_login_location()) = 0, 'B cannot read A''s sign-in history');
reset role;
select pg_temp.check((select count(*) = 2 and bool_and(user_id = '00000000-0000-0000-0000-00000000000a' and email_hash = :'email_a')
  and max(char_length(user_agent)) = 512 from public.auth_login_events),
  'login events take the user and email from the JWT and cap the user agent');

\echo 'ALL DATABASE TESTS PASSED'
