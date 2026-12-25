-- Two-step session tests: business data needs a session that passed two-step
-- sign-in (aal2). Runs after admin.sql in the same database, with sign-ups
-- open. Any failed check raises and the runner exits non-zero.
\set ON_ERROR_STOP on
reset role;

-- Sets the caller. aal null leaves the claim out.
create or replace function pg_temp.act_as(uid uuid, aal text default 'aal2') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    (case when aal is null then jsonb_build_object('sub', uid) else jsonb_build_object('sub', uid, 'aal', aal) end)::text, false);
  execute 'set role authenticated';
end $$;
create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FAIL: %', what; end if;
  raise notice 'ok   %', what;
end $$;
create or replace function pg_temp.try(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return 'ok';
exception when others then
  return sqlstate;
end $$;
grant execute on function pg_temp.act_as(uuid, text), pg_temp.check(boolean, text), pg_temp.try(text) to authenticated;

-- People: an owner, a member of the same business, an approved person with
-- no business there, and a member whose account is waiting for approval.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000002a1', 'ts-owner@example.com'),
  ('00000000-0000-0000-0000-0000000002a2', 'ts-member@example.com'),
  ('00000000-0000-0000-0000-0000000002a3', 'ts-outsider@example.com'),
  ('00000000-0000-0000-0000-0000000002a4', 'ts-waiting@example.com');
select pg_temp.check((select count(*) from public.user_accounts where status = 'approved' and user_id in (
  '00000000-0000-0000-0000-0000000002a1', '00000000-0000-0000-0000-0000000002a2',
  '00000000-0000-0000-0000-0000000002a3', '00000000-0000-0000-0000-0000000002a4')) = 4, 'test accounts start approved');

-- 1. With two-step, the owner sets up a business with data everywhere -------
select pg_temp.act_as('00000000-0000-0000-0000-0000000002a1');
select public.create_business('Two Step Co', 'corporation', 'BC') as biz \gset
select set_config('test.biz', :'biz', false);
insert into public.business_members (business_id, user_id, role) values
  (:'biz', '00000000-0000-0000-0000-0000000002a2', 'member'),
  (:'biz', '00000000-0000-0000-0000-0000000002a4', 'member');
insert into public.clients (business_id, name, province) values (:'biz', 'Two Step client', 'BC') returning id as client \gset
insert into public.documents (business_id, file_name, mime_type, size_bytes) values (:'biz', 'ts-receipt.pdf', 'application/pdf', 1000)
  returning id as doc, storage_path as path \gset
select set_config('test.path', :'path', false);
insert into storage.objects (bucket_id, name, metadata) values ('documents', :'path', '{"size": 1000}');
-- A second document still waiting for its file, so an upload to its path
-- would be allowed for a member with two-step.
insert into public.documents (business_id, file_name, mime_type, size_bytes) values (:'biz', 'ts-waiting.pdf', 'application/pdf', 1000)
  returning storage_path as path2 \gset
select set_config('test.path2', :'path2', false);
insert into public.expenses (business_id, source, expense_date, vendor, category, total_cents)
  values (:'biz', 'manual', '2026-11-02', 'Two Step vendor', 'Office supplies', 2100);
insert into public.mileage_trips (business_id, trip_date, start_location, end_location, purpose, distance_km)
  values (:'biz', '2026-06-02', 'A', 'B', 'Visit', 12);
insert into public.ai_usage (business_id, model, input_tokens, output_tokens) values (:'biz', 'm', 10, 5);
select public.save_invoice(:'biz', null, :'client', 'TS-1', '2026-11-01', '2026-12-01', '',
  '[{"description":"Work","quantity":"1","unit_price_cents":5000}]') as inv \gset
select set_config('test.inv', :'inv', false);
select public.save_invoice(:'biz', null, :'client', 'TS-2', '2026-11-01', '2026-12-01', '',
  '[{"description":"Draft","quantity":"1","unit_price_cents":100}]') as draft \gset
select set_config('test.draft', :'draft', false);
select public.set_invoice_status(:'inv', 'send');
insert into public.invoice_payments (business_id, invoice_id, paid_on, amount_cents) values (:'biz', :'inv', '2026-11-20', 100);
insert into public.invoice_emails (business_id, invoice_id, sent_to, subject) values (:'biz', :'inv', 'ts-client@example.com', 'Invoice');
insert into public.invoice_pay_links (business_id, invoice_id, link_id, url, amount_cents) values (:'biz', :'inv', 'plink_ts', 'https://buy.stripe.com/ts', 100);
select pg_temp.check(public.is_member(:'biz') and public.is_owner(:'biz'), 'aal2 owner: is_member and is_owner are true');
reset role;

-- Tables holding business data: everything with a business_id, plus businesses.
create temporary table data_tables as
  select c.table_name::text as t from information_schema.columns c
  where c.table_schema = 'public' and c.column_name = 'business_id'
  union select 'businesses';
grant select on data_tables to authenticated;
select pg_temp.check((select count(*) from data_tables) = 13, 'the list of business data tables is complete');

-- What a refused session tries: read every table and the files, add to every
-- table, call every writing function, then update and delete everything.
-- may_create: an approved person with two-step may still start a business of
-- their own, so that call is only expected to fail for the others.
create or replace function pg_temp.check_refused(who text, may_create boolean default false) returns void language plpgsql as $$
declare
  r record;
  n bigint;
  biz constant text := current_setting('test.biz');
  inv constant text := current_setting('test.inv');
begin
  perform pg_temp.check(not public.is_member(biz::uuid) and not public.is_owner(biz::uuid), who || ': is_member and is_owner are false');
  if not may_create then
    perform pg_temp.check(pg_temp.try('select public.create_business(''Sneaky'', ''corporation'', ''BC'')') = '42501', who || ': cannot create a business');
  end if;
  for r in select t from data_tables loop
    execute format('select count(*) from public.%I where %I = %L', r.t, case when r.t = 'businesses' then 'id' else 'business_id' end, biz) into n;
    perform pg_temp.check(n = 0, format('%s: reads nothing from %s', who, r.t));
  end loop;
  perform pg_temp.check((select count(*) from storage.objects where name = current_setting('test.path')) = 0, who || ': sees no document files');
  perform pg_temp.check((select bool_and(pg_temp.try(s) = '42501') from unnest(array[
    format('insert into public.clients (business_id, name) values (%L, ''x'')', biz),
    format('insert into public.expenses (business_id, source, expense_date, vendor, category, total_cents) values (%L, ''manual'', ''2026-01-01'', ''x'', ''x'', 1)', biz),
    format('insert into public.documents (business_id, file_name, mime_type, size_bytes) values (%L, ''x.pdf'', ''application/pdf'', 1)', biz),
    format('insert into public.mileage_trips (business_id, trip_date, start_location, end_location, purpose, distance_km) values (%L, ''2026-01-01'', ''A'', ''B'', ''x'', 1)', biz),
    format('insert into public.ai_usage (business_id, model) values (%L, ''x'')', biz),
    format('insert into public.business_members (business_id, user_id) values (%L, gen_random_uuid())', biz),
    format('insert into public.invoice_payments (business_id, invoice_id, paid_on, amount_cents) values (%L, %L, ''2026-01-01'', 1)', biz, inv),
    format('insert into public.invoice_emails (business_id, invoice_id, sent_to, subject) values (%L, %L, ''a@b.co'', ''x'')', biz, inv),
    format('insert into public.invoice_pay_links (business_id, invoice_id, link_id, url, amount_cents) values (%L, %L, ''p'', ''https://x.co'', 1)', biz, inv),
    format('select public.save_invoice(%L, null, gen_random_uuid(), ''X'', ''2026-01-01'', ''2026-01-02'', '''', ''[{"description":"x","quantity":"1","unit_price_cents":1}]'')', biz),
    format('select public.set_invoice_status(%L, ''void'')', inv),
    format('select public.set_invoice_status(%L, ''delete'')', current_setting('test.draft')),
    format('insert into storage.objects (bucket_id, name) values (''documents'', %L)', current_setting('test.path2'))
  ]) s), who || ': cannot add business data, change invoices or upload files');
  update public.businesses set name = 'hijacked';
  update public.business_members set role = 'owner';
  update public.clients set name = 'hijacked';
  update public.documents set file_name = 'hijacked.pdf';
  update public.expenses set total_cents = 1;
  update public.mileage_trips set purpose = 'hijacked';
  update public.invoice_pay_links set active = false;
  delete from public.invoice_payments;
  delete from public.expenses;
  delete from public.mileage_trips;
  delete from public.clients;
  delete from public.documents;
  delete from storage.objects;
  delete from public.business_members;
  delete from public.businesses;
end $$;
grant execute on function pg_temp.check_refused(text, boolean) to authenticated;

-- Run as the database owner: everything set up above is still there, unchanged.
create or replace function pg_temp.check_kept(who text) returns void language plpgsql as $$
declare
  biz constant uuid := current_setting('test.biz')::uuid;
begin
  perform pg_temp.check(
    (select name from public.businesses where id = biz) = 'Two Step Co'
    and (select count(*) from public.business_members where business_id = biz) = 3
    and (select count(*) from public.business_members where business_id = biz and role = 'owner') = 1
    and (select name from public.clients where business_id = biz) = 'Two Step client'
    and (select array_agg(file_name order by file_name) from public.documents where business_id = biz) = array['ts-receipt.pdf', 'ts-waiting.pdf']
    and (select total_cents from public.expenses where business_id = biz) = 2100
    and (select purpose from public.mileage_trips where business_id = biz) = 'Visit'
    and (select count(*) from public.invoices where business_id = biz) = 2
    and (select status from public.invoices where id = current_setting('test.inv')::uuid) = 'sent'
    and (select count(*) from public.invoice_payments where business_id = biz) = 1
    and (select active from public.invoice_pay_links where business_id = biz)
    and (select count(*) from storage.objects where name = current_setting('test.path')) = 1
    and (select count(*) from storage.objects where name = current_setting('test.path2')) = 0
    and (select count(*) from public.businesses where name = 'Sneaky') = 0,
    who || ': all data is kept');
end $$;

-- 2. Password step only (aal1): refused, owner and member alike -------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000002a1', 'aal1');
select pg_temp.check_refused('aal1 owner');
reset role;
select pg_temp.check_kept('aal1 owner');
select pg_temp.act_as('00000000-0000-0000-0000-0000000002a2', 'aal1');
select pg_temp.check_refused('aal1 member');
reset role;
select pg_temp.check_kept('aal1 member');

-- 3. No aal claim at all: refused ---------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000002a1', null);
select pg_temp.check_refused('owner with no aal claim');
reset role;
select pg_temp.check_kept('owner with no aal claim');
select pg_temp.act_as('00000000-0000-0000-0000-0000000002a1', '');
select pg_temp.check_refused('owner with an empty aal claim');
reset role;
select pg_temp.check_kept('owner with an empty aal claim');

-- 4. Two-step but not a member, or not approved: still refused ----------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000002a3');
select pg_temp.check((select count(*) from public.businesses) = 0, 'aal2 outsider sees no business');
select pg_temp.check_refused('aal2 non-member', true);
reset role;
select pg_temp.check_kept('aal2 non-member');
-- The outsider can still start a business of their own.
select pg_temp.act_as('00000000-0000-0000-0000-0000000002a3');
-- The count runs in its own statement: a statement does not see rows written
-- by a function it called itself.
select pg_temp.try('select public.create_business(''Outsider Own'', ''corporation'', ''BC'')') as outsider_create \gset
select pg_temp.check(:'outsider_create' = 'ok'
  and (select count(*) from public.businesses where name = 'Outsider Own') = 1, 'aal2 approved non-member can create their own business');
reset role;

update public.user_accounts set status = 'pending' where user_id = '00000000-0000-0000-0000-0000000002a4';
select pg_temp.act_as('00000000-0000-0000-0000-0000000002a4');
select pg_temp.check_refused('aal2 unapproved member');
reset role;
select pg_temp.check_kept('aal2 unapproved member');

-- 5. The sign-in functions still work before the two-step code ---------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000002a1', 'aal', 'aal1', 'email', 'ts-owner@example.com')::text, false);
set role authenticated;
select pg_temp.check(pg_temp.try('select public.clear_login_lockout()') = 'ok'
  and pg_temp.try('select public.record_login_event(null, ''allowed'', ''CA'', null, null, null, null, null, null, null)') = 'ok'
  and pg_temp.try('select * from public.previous_login_location()') = 'ok'
  and public.my_account_status() = 'approved'
  and not public.is_platform_admin(),
  'aal1: lockout, login events, previous location and account status still work');
reset role;

-- 6. With two-step, members still read and write --------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000002a2');
select pg_temp.check(public.is_member(:'biz') and not public.is_owner(:'biz'), 'aal2 member: is_member true, is_owner false');
select pg_temp.check((select count(*) from public.businesses where id = :'biz') = 1
  and (select count(*) from public.clients where business_id = :'biz') = 1
  and (select count(*) from public.invoices where business_id = :'biz') = 2
  and (select count(*) from public.invoice_balances where business_id = :'biz') = 2
  and (select count(*) from public.expenses where business_id = :'biz') = 1
  and (select count(*) from storage.objects where name = :'path') = 1, 'aal2 member reads business data and document files');
insert into public.expenses (business_id, source, expense_date, vendor, category, total_cents)
  values (:'biz', 'manual', '2026-11-03', 'Member vendor', 'Office supplies', 500) returning id as member_exp \gset
update public.expenses set total_cents = 600 where id = :'member_exp';
select pg_temp.check((select total_cents from public.expenses where id = :'member_exp') = 600, 'aal2 member adds and edits an expense');
delete from public.expenses where id = :'member_exp';
select pg_temp.check((select count(*) from public.expenses where id = :'member_exp') = 0, 'aal2 member deletes an expense');
insert into storage.objects (bucket_id, name) values ('documents', :'path2');
select pg_temp.check((select count(*) from storage.objects where name = :'path2') = 1, 'aal2 member uploads the file for a waiting document');
delete from storage.objects where name = :'path2';
select pg_temp.check((select count(*) from storage.objects where name = :'path2') = 0, 'aal2 member deletes a document file');
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-0000000002a1');
update public.businesses set tagline = 'two-step ok' where id = :'biz';
select pg_temp.check((select tagline from public.businesses where id = :'biz') = 'two-step ok', 'aal2 owner edits the business');
select public.save_invoice(:'biz', :'draft', :'client', 'TS-2', '2026-11-01', '2026-12-01', 'edited',
  '[{"description":"Draft","quantity":"2","unit_price_cents":100}]');
select pg_temp.check((select subtotal_cents from public.invoices where id = :'draft') = 200, 'aal2 owner edits a draft invoice');
reset role;

\echo 'ALL TWO-STEP TESTS PASSED'
