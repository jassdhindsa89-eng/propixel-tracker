-- Account approval and admin dashboard tests. Runs after isolation.sql in the
-- same database. Any failed check raises and the runner exits non-zero.
\set ON_ERROR_STOP on
reset role;

create or replace function pg_temp.act_as(uid uuid, aal text default 'aal2') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'aal', aal)::text, false);
  execute 'set role authenticated';
end $$;
create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FAIL: %', what; end if;
  raise notice 'ok   %', what;
end $$;
-- Runs a statement as the current role and returns its error code, or 'ok'.
create or replace function pg_temp.try(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return 'ok';
exception when others then
  return sqlstate;
end $$;
grant execute on function pg_temp.act_as(uuid, text), pg_temp.check(boolean, text), pg_temp.try(text) to anon, authenticated;

-- Every admin function, with arguments that would work for an admin.
create temporary table admin_calls (stmt text);
grant select on admin_calls to anon, authenticated;
insert into admin_calls values
  ('select public.admin_overview()'),
  ('select public.admin_list_accounts()'),
  ('select public.admin_get_account(''00000000-0000-0000-0000-0000000000e1'')'),
  ('select public.admin_list_businesses()'),
  ('select public.admin_system_health()'),
  ('select public.admin_get_settings()'),
  ('select public.admin_list_activity()'),
  ('select public.admin_set_account_status(''00000000-0000-0000-0000-0000000000e1'', ''suspend'')'),
  ('select public.admin_set_account_note(''00000000-0000-0000-0000-0000000000e1'', ''x'')'),
  ('select public.admin_set_signup_mode(''approval'')');
select pg_temp.check(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname like 'admin\_%' and has_function_privilege('authenticated', p.oid, 'EXECUTE')
     and not exists (select 1 from admin_calls c where c.stmt like '%.' || p.proname || '(%')) = 0
  and (select count(*) from admin_calls) = 10,
  'every callable admin function is in the refusal tests'
);
select pg_temp.check(
  (select bool_and(p.prosecdef and 'search_path=""' = any (p.proconfig)) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and (p.proname like 'admin\_%' or p.proname in ('is_platform_admin', 'my_account_status', 'create_user_account', 'user_accounts_guard', 'platform_admins_log',
     'platform_admins_guard', 'platform_admins_guard_truncate', 'is_last_admin'))
     and p.proname not in ('admin_document_problem', 'admin_activity_guard')),
  'admin functions are security definer with an empty search_path'
);

-- 1. The migration keeps existing people working ---------------------------
select pg_temp.check((select status = 'approved' and status_changed_at is null from public.user_accounts where user_id = '00000000-0000-0000-0000-0000000000e1'),
  'an account from before the migration is approved');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
select pg_temp.check((select count(*) from public.businesses where name = 'Existing Co') = 1 and (select count(*) from public.clients) = 1,
  'an existing user still reads their business data');
update public.clients set notes = 'still editable';
select pg_temp.check((select notes from public.clients) = 'still editable', 'an existing user still writes their business data');
select public.create_business('Existing Two', 'corporation', 'BC');
select pg_temp.check((select count(*) from public.businesses) = 2 and public.my_account_status() = 'approved', 'an existing user can still add a business');
reset role;

-- 2. Admins. Added by hand, as in production. --------------------------------
select set_config('request.jwt.claims', '', false);
insert into auth.users (id, email, email_confirmed_at, last_sign_in_at) values
  ('00000000-0000-0000-0000-0000000000f1', 'admin1@example.com', now(), now()),
  ('00000000-0000-0000-0000-0000000000f2', 'admin2@example.com', now(), now());
insert into public.platform_admins (user_id) select id from auth.users where email = 'admin1@example.com';
select pg_temp.check((select action = 'admin_added' and target_email = 'admin1@example.com' and actor_id is null from public.admin_activity order by id desc limit 1),
  'adding an admin by hand is in the activity log');

-- 3. Everyone else is refused by every admin function -----------------------
-- e1 owns a business; f2 is a plain account with no business.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
select pg_temp.check((select bool_and(pg_temp.try(stmt) = '42501') from admin_calls), 'a business owner is refused by every admin function');
select pg_temp.check(not public.is_platform_admin(), 'a business owner is not an admin');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f2');
select pg_temp.check((select bool_and(pg_temp.try(stmt) = '42501') from admin_calls), 'a normal user is refused by every admin function');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1', 'aal1');
select pg_temp.check((select bool_and(pg_temp.try(stmt) = '42501') from admin_calls), 'an admin without two-step is refused by every admin function');
select pg_temp.check(not public.is_platform_admin(), 'an admin without two-step is not treated as an admin');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f1"}', false);
select pg_temp.check((select bool_and(pg_temp.try(stmt) = '42501') from admin_calls), 'an admin session with no sign-in level is refused');
select set_config('request.jwt.claims', '', false);
select pg_temp.check((select bool_and(pg_temp.try(stmt) = '42501') from admin_calls), 'no session is refused by every admin function');
reset role;
set role anon;
select pg_temp.check((select bool_and(pg_temp.try(stmt) = '42501') from admin_calls), 'a signed-out visitor is refused by every admin function');
select pg_temp.check(pg_temp.try('select public.is_platform_admin()') = '42501' and pg_temp.try('select public.my_account_status()') = '42501',
  'a signed-out visitor cannot ask about admins or account status');
reset role;
select pg_temp.check((select status = 'approved' and admin_note = '' from public.user_accounts where user_id = '00000000-0000-0000-0000-0000000000e1')
  and (select signup_mode from public.platform_settings) = 'open', 'none of the refused calls changed anything');

-- 4. Nobody reaches the tables directly, not even an admin ------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
select pg_temp.check((select bool_and(pg_temp.try(format(s, t)) = '42501')
  from unnest(array['user_accounts', 'platform_admins', 'platform_settings', 'admin_activity']) t,
       unnest(array['select * from public.%I', 'delete from public.%I', 'insert into public.%I default values']) s),
  'the admin tables are closed to signed-in users');
select pg_temp.check(pg_temp.try('insert into public.platform_admins (user_id) values (auth.uid())') = '42501'
  and pg_temp.try('update public.user_accounts set status = ''approved''') = '42501', 'nobody can make themselves an admin or approve themselves');
select pg_temp.check((select bool_and(pg_temp.try(s) = '42501') from unnest(array[
  'select * from public.admin_account_facts()', 'select * from public.admin_stored_files()',
  'select public.admin_log(''approve'', null, ''{}'')', 'select public.admin_assert()', 'select public.is_last_admin(auth.uid())']) s), 'the internal helpers are not callable');
reset role;
set role anon;
select pg_temp.check((select bool_and(pg_temp.try(format('select * from public.%I', t)) = '42501')
  from unnest(array['user_accounts', 'platform_admins', 'platform_settings', 'admin_activity']) t), 'the admin tables are closed to signed-out visitors');
reset role;

-- 5. Sign-up modes -----------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
select pg_temp.check(public.is_platform_admin() and (select bool_and(pg_temp.try(stmt) = 'ok') from admin_calls where stmt not like '%set\_%'),
  'an admin with two-step can use the admin reads');
select pg_temp.check(pg_temp.try('select public.admin_set_signup_mode(''closed'')') = '22023', 'an unknown sign-up mode is rejected');
select public.admin_set_signup_mode('approval');
reset role;
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000000d1', 'new@example.com', now());
select pg_temp.check((select status from public.user_accounts where user_id = '00000000-0000-0000-0000-0000000000d1') = 'pending', 'approval required: a new account waits');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
select public.admin_set_signup_mode('open');
reset role;
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000000d2', 'open@example.com', now());
select pg_temp.check((select status from public.user_accounts where user_id = '00000000-0000-0000-0000-0000000000d2') = 'approved', 'open: a new account is approved');
select pg_temp.check((select status from public.user_accounts where user_id = '00000000-0000-0000-0000-0000000000d1') = 'pending', 'switching back to open does not approve people already waiting');

-- 6. Pending, declined and suspended people can't reach business data ------
-- d1 was added to a business by its owner, which must not get around approval.
select id as biz_e from public.businesses where name = 'Existing Co' \gset
select set_config('test.biz_e', :'biz_e', false);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
insert into public.business_members (business_id, user_id, role) values (:'biz_e', '00000000-0000-0000-0000-0000000000d1', 'owner');
insert into public.documents (business_id, file_name, mime_type, size_bytes) values (:'biz_e', 'receipt.pdf', 'application/pdf', 1000) returning storage_path as path_e \gset
select set_config('test.path_e', :'path_e', false);
insert into storage.objects (bucket_id, name, metadata) values ('documents', :'path_e', '{"size": 1000}');
insert into public.expenses (business_id, source, expense_date, vendor, category, total_cents) values (:'biz_e', 'manual', '2026-11-02', 'Staples', 'Office supplies', 2100);
insert into public.mileage_trips (business_id, trip_date, start_location, end_location, purpose, distance_km) values (:'biz_e', '2026-06-02', 'A', 'B', 'Visit', 12);
insert into public.ai_usage (business_id, model, input_tokens, output_tokens) values (:'biz_e', 'm', 1200, 300);
select public.save_invoice(:'biz_e', null, (select id from public.clients), 'E-1', '2026-11-01', '2026-12-01', '',
  '[{"description":"Work","quantity":"1","unit_price_cents":123456}]') as inv_e \gset
select set_config('test.inv_e', :'inv_e', false);
select public.set_invoice_status(:'inv_e', 'send');
insert into public.invoice_payments (business_id, invoice_id, paid_on, amount_cents) values (:'biz_e', :'inv_e', '2026-11-20', 100);
insert into public.invoice_emails (business_id, invoice_id, sent_to, subject) values (:'biz_e', :'inv_e', 'secret-client@example.com', 'Invoice');
insert into public.invoice_pay_links (business_id, invoice_id, link_id, url, amount_cents) values (:'biz_e', :'inv_e', 'plink_e', 'https://buy.stripe.com/e', 100);
reset role;

-- Tables holding business data: everything with a business_id, plus businesses.
create temporary table data_tables as
  select c.table_name::text as t from information_schema.columns c
  where c.table_schema = 'public' and c.column_name = 'business_id'
  union select 'businesses';
grant select on data_tables to authenticated;
select pg_temp.check((select count(*) from data_tables) = 13, 'the list of business data tables is complete');

create or replace function pg_temp.check_locked_out(who text) returns void language plpgsql as $$
declare
  r record;
  n bigint;
begin
  for r in select t from data_tables loop
    execute format('select count(*) from public.%I', r.t) into n;
    perform pg_temp.check(n = 0, format('%s: reads nothing from %s', who, r.t));
  end loop;
  select count(*) into n from storage.objects;
  perform pg_temp.check(n = 0, who || ': sees no files');
  perform pg_temp.check((select bool_and(pg_temp.try(s) = '42501') from unnest(array[
    'select public.create_business(''Sneaky'', ''corporation'', ''BC'')',
    format('insert into public.clients (business_id, name) values (%L, ''x'')', current_setting('test.biz_e')),
    format('insert into public.expenses (business_id, source, expense_date, vendor, category, total_cents) values (%L, ''manual'', ''2026-01-01'', ''x'', ''x'', 1)', current_setting('test.biz_e')),
    format('insert into public.documents (business_id, file_name, mime_type, size_bytes) values (%L, ''x.pdf'', ''application/pdf'', 1)', current_setting('test.biz_e')),
    format('insert into public.mileage_trips (business_id, trip_date, start_location, end_location, purpose, distance_km) values (%L, ''2026-01-01'', ''A'', ''B'', ''x'', 1)', current_setting('test.biz_e')),
    format('insert into public.ai_usage (business_id, model) values (%L, ''x'')', current_setting('test.biz_e')),
    format('insert into public.business_members (business_id, user_id) values (%L, gen_random_uuid())', current_setting('test.biz_e')),
    format('insert into public.invoice_payments (business_id, invoice_id, paid_on, amount_cents) values (%L, %L, ''2026-01-01'', 1)', current_setting('test.biz_e'), current_setting('test.inv_e')),
    format('insert into public.invoice_emails (business_id, invoice_id, sent_to, subject) values (%L, %L, ''a@b.co'', ''x'')', current_setting('test.biz_e'), current_setting('test.inv_e')),
    format('insert into public.invoice_pay_links (business_id, invoice_id, link_id, url, amount_cents) values (%L, %L, ''p'', ''https://x.co'', 1)', current_setting('test.biz_e'), current_setting('test.inv_e')),
    format('select public.save_invoice(%L, null, gen_random_uuid(), ''X'', ''2026-01-01'', ''2026-01-02'', '''', ''[{"description":"x","quantity":"1","unit_price_cents":1}]'')', current_setting('test.biz_e')),
    format('select public.set_invoice_status(%L, ''void'')', current_setting('test.inv_e')),
    'insert into storage.objects (bucket_id, name) values (''documents'', ''x/y'')'
  ]) s), who || ': cannot add or change business data');
  update public.businesses set name = 'hijacked';
  update public.clients set name = 'hijacked';
  delete from public.expenses;
  delete from public.documents;
  delete from public.mileage_trips;
  delete from public.invoice_payments;
  delete from storage.objects;
  delete from public.businesses;
end $$;
grant execute on function pg_temp.check_locked_out(text) to authenticated;
create or replace function pg_temp.check_kept(who text) returns void language plpgsql as $$
begin
  perform pg_temp.check(
    (select name from public.businesses where id = current_setting('test.biz_e')::uuid) = 'Existing Co'
    and (select count(*) from public.clients where business_id = current_setting('test.biz_e')::uuid and name = 'Existing client') = 1
    and (select count(*) from public.expenses where business_id = current_setting('test.biz_e')::uuid) = 1
    and (select count(*) from public.documents where business_id = current_setting('test.biz_e')::uuid) = 1
    and (select count(*) from public.mileage_trips where business_id = current_setting('test.biz_e')::uuid) = 1
    and (select count(*) from public.invoice_payments where business_id = current_setting('test.biz_e')::uuid) = 1
    and (select count(*) from storage.objects where name = current_setting('test.path_e')) = 1,
    who || ': all data is kept');
end $$;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
select pg_temp.check(public.my_account_status() = 'pending', 'a waiting person can see their own status');
select pg_temp.check_locked_out('pending');
reset role;
select pg_temp.check_kept('pending');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
select public.admin_set_account_status('00000000-0000-0000-0000-0000000000d1', 'decline');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
select pg_temp.check(public.my_account_status() = 'declined', 'a declined person can see their own status');
select pg_temp.check_locked_out('declined');
reset role;
select pg_temp.check_kept('declined');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
select public.admin_set_account_status('00000000-0000-0000-0000-0000000000e1', 'suspend');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
select pg_temp.check_locked_out('suspended');
reset role;
select pg_temp.check_kept('suspended');

-- A missing status row counts as waiting, never as approved.
delete from public.user_accounts where user_id = '00000000-0000-0000-0000-0000000000d1';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
select pg_temp.check(public.my_account_status() = 'pending', 'an account with no status counts as waiting');
select pg_temp.check_locked_out('no status');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
select public.admin_set_account_status('00000000-0000-0000-0000-0000000000d1', 'approve');
select public.admin_set_account_status('00000000-0000-0000-0000-0000000000e1', 'reactivate');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
select pg_temp.check((select count(*) from public.businesses) = 2 and (select count(*) from public.invoices) = 1, 'a reactivated person has everything back');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
select pg_temp.check((select count(*) from public.businesses where id = :'biz_e') = 1, 'an approved person reaches the business they were added to');
reset role;

-- 7. Status rules -------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
select pg_temp.check((select bool_and(pg_temp.try(format('select public.admin_set_account_status(%L, %L)', '00000000-0000-0000-0000-0000000000d2', a)) = 'LR003')
  from unnest(array['approve', 'decline', 'reactivate', 'delete', null]) a), 'an approved account can only be suspended');
select pg_temp.check(pg_temp.try('select public.admin_set_account_status(gen_random_uuid(), ''suspend'')') = 'P0002', 'an unknown account is reported');
select pg_temp.check(pg_temp.try('select public.admin_set_account_status(''00000000-0000-0000-0000-0000000000f1'', ''suspend'')') = 'LR001', 'an admin cannot suspend themselves');
reset role;
select pg_temp.check(pg_temp.try('update public.user_accounts set status = ''suspended'' where user_id = ''00000000-0000-0000-0000-0000000000f1''') = 'LR002',
  'the last admin cannot be suspended, even by hand');
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000f2');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f2');
select public.admin_set_account_status('00000000-0000-0000-0000-0000000000f1', 'suspend');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
select pg_temp.check(not public.is_platform_admin() and (select bool_and(pg_temp.try(stmt) = '42501') from admin_calls), 'a suspended admin is refused by every admin function');
reset role;
select pg_temp.check(pg_temp.try('update public.user_accounts set status = ''suspended'' where user_id = ''00000000-0000-0000-0000-0000000000f2''') = 'LR002',
  'a suspended admin does not count as a remaining admin');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f2');
select public.admin_set_account_status('00000000-0000-0000-0000-0000000000f1', 'reactivate');
reset role;

-- 8. Activity log -------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
select public.admin_set_account_note('00000000-0000-0000-0000-0000000000d2', '  called about set-up  ');
select public.admin_set_account_note('00000000-0000-0000-0000-0000000000d2', 'called about set-up');
select pg_temp.check(pg_temp.try('select public.admin_set_account_note(''00000000-0000-0000-0000-0000000000d2'', repeat(''x'', 2001))') = '22023', 'a note has a length limit');
select pg_temp.check(public.admin_get_account('00000000-0000-0000-0000-0000000000d2') ->> 'admin_note' = 'called about set-up', 'an admin reads the note back');
reset role;
select pg_temp.check((select array_agg(action order by id) from public.admin_activity) =
  array['admin_added', 'signup_mode', 'signup_mode', 'decline', 'suspend', 'approve', 'reactivate', 'admin_added', 'suspend', 'reactivate', 'note'],
  'every admin action is logged once, and refused or unchanged ones are not');
select pg_temp.check((select actor_email = 'admin1@example.com' and target_email = 'new@example.com' and details = '{"from":"pending","to":"declined"}'
  from public.admin_activity where action = 'decline'), 'the log says who, what and to whom');
select pg_temp.check((select details::text not like '%called%' from public.admin_activity where action = 'note'), 'the log does not repeat the note');
select pg_temp.check((select bool_and(pg_temp.try(s) = '42501') from unnest(array[
  'update public.admin_activity set action = ''note''', 'delete from public.admin_activity', 'truncate public.admin_activity']) s),
  'the activity log cannot be edited or deleted, even by the database owner');

-- 9. Numbers --------------------------------------------------------------------
insert into auth.users (id, email, created_at, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000c1', 'stuck@example.com', now() - interval '10 days', now() - interval '9 days'),
  ('00000000-0000-0000-0000-0000000000c2', 'recent@example.com', now() - interval '1 day', now() - interval '1 day');
insert into auth.mfa_factors (user_id, status, created_at) values
  ('00000000-0000-0000-0000-0000000000c1', 'unverified', now() - interval '9 days'),
  ('00000000-0000-0000-0000-0000000000e1', 'verified', now() - interval '89 days');
select pg_temp.check((select next_step = 'two_step' and is_stuck and waiting_since < now() - interval '8 days' from public.admin_account_facts() where email = 'stuck@example.com'),
  'someone who stopped at two-step is stuck');
select pg_temp.check((select next_step = 'two_step' and not is_stuck from public.admin_account_facts() where email = 'recent@example.com'), 'someone who signed up yesterday is not stuck yet');
select pg_temp.check((select next_step = 'details' and business_count = 2 from public.admin_account_facts() where email = 'existing@example.com'), 'business details are the next step until they are filled in');
update public.businesses set address = '1 Main St', email = 'hi@example.com', gst_number = '123456789 RT 0001', pst_number = 'PST-SECRET' where id = :'biz_e';
select pg_temp.check((select next_step is null and not is_stuck and waiting_since is null from public.admin_account_facts() where email = 'existing@example.com'), 'someone with every step done has no next step');
update public.user_accounts set status = 'pending' where user_id = '00000000-0000-0000-0000-0000000000c1';
insert into auth.mfa_factors (user_id, status, created_at) values ('00000000-0000-0000-0000-0000000000c1', 'verified', now() - interval '9 days');
select pg_temp.check((select next_step = 'business' and not is_stuck from public.admin_account_facts() where email = 'stuck@example.com'), 'someone waiting for approval is not counted as stuck');

insert into public.documents (business_id, file_name, mime_type, size_bytes, created_by) select :'biz_e', 'f' || g, 'application/pdf', 1, gen_random_uuid() from generate_series(1, 4) g;
update public.documents set status = 'failed', error = 'SECRET customer text' where file_name = 'f1';
update public.documents set status = 'needs_review', error = 'The AI couldn''t read this document. Please enter the details yourself.' where file_name = 'f2';
update public.documents set status = 'needs_review', error = 'AI reading is off for this business. Please enter the details yourself.' where file_name = 'f3';
update public.documents set status = 'needs_review', error = 'This business has used its 100 AI reads for today. Please enter the details yourself.' where file_name = 'f4';
insert into public.auth_login_attempts (email_hash, ip_hash, failed_count, locked_until)
  select encode(sha256(convert_to('existing@example.com', 'UTF8')), 'hex'), repeat(g::text, 64), 5, now() + interval '10 minutes' from generate_series(1, 2) g;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
select public.admin_overview() as o, public.admin_system_health() as h, public.admin_list_businesses() as b, public.admin_list_accounts() as a,
  public.admin_get_account('00000000-0000-0000-0000-0000000000e1') as one, public.admin_list_activity() as log \gset
reset role;
select pg_temp.check((:'o'::jsonb #>> '{accounts,total}')::int = (select count(*) from auth.users) and jsonb_array_length(:'o'::jsonb -> 'days') = 30
  and (select sum((d ->> 'invoices')::int) from jsonb_array_elements(:'o'::jsonb -> 'days') d) = (select count(*) from public.invoices), 'the overview counts match the tables');
select pg_temp.check((:'o'::jsonb #>> '{totals,storage_bytes}')::int = 1000 and (:'h'::jsonb #>> '{storage_businesses,0,bytes}')::int = 1000, 'storage is added up from the stored files');
select pg_temp.check((:'o'::jsonb #>> '{failed_reads,count}')::int = 2 and (:'h'::jsonb #>> '{documents,rejected}')::int = 1 and (:'h'::jsonb #>> '{documents,unreadable}')::int = 1,
  'AI switched off or used up is not a failed read');
-- Two unusual sign-ins: the locks above, and the blocked travel that isolation.sql recorded.
select pg_temp.check((:'o'::jsonb #>> '{accounts,waiting,first,0,email}') = 'stuck@example.com' and (:'o'::jsonb #>> '{lockouts,first,0,email}') = 'existing@example.com'
  and (:'o'::jsonb #>> '{lockouts,count}')::int = 2, 'people waiting and unusual lockouts need attention');
select pg_temp.check((:'b'::jsonb ->> 'total')::int = (select count(*) from public.businesses)
  and (select (r ->> 'invoices')::int = 1 and (r ->> 'members')::int = 2 and r #>> '{owners,0,email}' = 'existing@example.com'
       from jsonb_array_elements(:'b'::jsonb -> 'rows') r where r ->> 'name' = 'Existing Co'), 'businesses show record counts and the owner');

-- 10. No customer data in anything an admin can read --------------------------
select pg_temp.check(not exists (
    select 1 from unnest(array[:'o', :'h', :'b', :'a', :'one', :'log']) as answer,
      unnest(array['cents', '1234.56', '123456', 'Existing client', 'secret-client', 'receipt.pdf', 'Staples', 'PST-SECRET', 'SECRET', '1 Main St',
        'gst', 'pst_', 'hash', repeat('1', 64), encode(sha256(convert_to('existing@example.com', 'UTF8')), 'hex'), 'storage_path', '"error"']) as secret
    where position(secret in answer) > 0),
  'admin answers contain no amounts, clients, receipts, tax numbers or hashes');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
select pg_temp.check((public.admin_list_accounts('EXIST') ->> 'total')::int = 1 and (public.admin_list_accounts('%') ->> 'total')::int = 0, 'search ignores case and has no wildcards');
select pg_temp.check((public.admin_list_accounts('', 'stuck') ->> 'total')::int = 0 and (public.admin_list_accounts('', 'pending') #>> '{rows,0,email}') = 'stuck@example.com', 'filters work');
select pg_temp.check(jsonb_array_length(public.admin_list_accounts('', 'all', 2, 1) -> 'rows') = 2 and not (public.admin_list_accounts() -> 'rows' -> 0 ? 'admin_note'), 'lists are paged and leave out notes');
select pg_temp.check(pg_temp.try('select public.admin_list_accounts('''', ''nope'')') = '22023', 'an unknown filter is rejected');
reset role;

-- Deleting a person keeps the log.
delete from auth.users where id = '00000000-0000-0000-0000-0000000000f2';
select pg_temp.check((select count(*) from public.admin_activity where actor_email = 'admin2@example.com') = 2
  and (select action = 'admin_removed' from public.admin_activity order by id desc limit 1), 'the log outlives the accounts in it');

-- 11. The last approved admin stays, however the removal is tried -----------
-- f1 is now the only admin.
create or replace function pg_temp.check_last_admin_kept(who text) returns void language plpgsql as $$
declare
  f1 constant text := '00000000-0000-0000-0000-0000000000f1';
  logged constant bigint := (select count(*) from public.admin_activity);
begin
  perform pg_temp.check(pg_temp.try(format('delete from public.platform_admins where user_id = %L', f1)) = 'LR002', who || ': cannot be deleted from the admin list');
  perform pg_temp.check(pg_temp.try('delete from public.platform_admins') = 'LR002', who || ': the admin list cannot be emptied');
  perform pg_temp.check(pg_temp.try(format('delete from auth.users where id = %L', f1)) = 'LR002', who || ': their auth user cannot be deleted');
  perform pg_temp.check(pg_temp.try(format('delete from public.user_accounts where user_id = %L', f1)) = 'LR002', who || ': their status cannot be deleted');
  perform pg_temp.check(pg_temp.try(format('update public.platform_admins set user_id = %L where user_id = %L', '00000000-0000-0000-0000-0000000000d2', f1)) = 'LR002', who || ': cannot be swapped for someone else');
  perform pg_temp.check((select bool_and(pg_temp.try(s) = 'LR002') from unnest(array[
    'truncate public.platform_admins', 'truncate public.user_accounts', 'truncate auth.users cascade']) s), who || ': truncate is refused');
  perform pg_temp.check(
    exists (select 1 from public.platform_admins p join public.user_accounts a using (user_id) join auth.users u on u.id = p.user_id
      where p.user_id = f1::uuid and a.status = 'approved')
    and (select count(*) from public.admin_activity) = logged, who || ': still an approved admin, and nothing was logged');
end $$;
select pg_temp.check_last_admin_kept('the only admin');
select pg_temp.check(pg_temp.try('update public.platform_admins set user_id = user_id') = 'ok', 'an update that changes nobody is allowed');

-- An admin who isn't approved doesn't count, and can be removed.
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check_last_admin_kept('the only approved admin');
delete from public.platform_admins where user_id = '00000000-0000-0000-0000-0000000000c1';
select pg_temp.check((select action = 'admin_removed' and target_email = 'stuck@example.com' from public.admin_activity order by id desc limit 1),
  'removing an admin who is not approved works and is logged');

-- With another approved admin, each way of removing one works and is logged.
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000d2');
select pg_temp.check(pg_temp.try('delete from public.platform_admins') = 'LR002' and (select count(*) from public.platform_admins) = 2,
  'two approved admins cannot be removed together');
select pg_temp.check(pg_temp.try('delete from auth.users where id in (select user_id from public.platform_admins)') = 'LR002' and (select count(*) from public.platform_admins) = 2,
  'the auth users of every admin cannot be deleted together');
update public.platform_admins set user_id = '00000000-0000-0000-0000-0000000000c2' where user_id = '00000000-0000-0000-0000-0000000000d2';
select pg_temp.check((select array_agg(action || ' ' || target_email order by id) from (select * from public.admin_activity order by id desc limit 2) l)
  = array['admin_removed open@example.com', 'admin_added recent@example.com'], 'swapping one admin for another logs both');
delete from public.platform_admins where user_id = '00000000-0000-0000-0000-0000000000c2';
select pg_temp.check((select action = 'admin_removed' and target_email = 'recent@example.com' from public.admin_activity order by id desc limit 1),
  'removing an admin while another remains works and is logged');
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000c2');
delete from auth.users where id = '00000000-0000-0000-0000-0000000000c2';
select pg_temp.check((select action = 'admin_removed' and target_email = 'recent@example.com' from public.admin_activity order by id desc limit 1)
  and not exists (select 1 from public.platform_admins where user_id = '00000000-0000-0000-0000-0000000000c2'),
  'deleting an admin''s auth user while another remains works and is logged with their email');
select pg_temp.check_last_admin_kept('the one left');

\echo 'ALL ADMIN TESTS PASSED'
