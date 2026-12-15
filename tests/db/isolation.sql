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

\echo 'ALL DATABASE TESTS PASSED'
