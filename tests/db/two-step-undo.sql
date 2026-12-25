-- Runs on the database two-step.sql left behind, twice:
--   psql -v phase=undone     after docs/two-step-session-checks-undo.sql
--   psql -v phase=reapplied  after the migration is applied again
-- Undone, a password-only (aal1) session reaches business data again, as it
-- did before the migration; approval is still required. Re-applied, it is
-- refused again.
\set ON_ERROR_STOP on
reset role;
select :'phase' = 'undone' as undone \gset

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
grant execute on function pg_temp.check(boolean, text), pg_temp.try(text) to authenticated;
select id as biz from public.businesses where name = 'Two Step Co' \gset

select pg_temp.check(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname in ('is_member', 'is_owner', 'create_business')
     and p.prosecdef and 'search_path=""' = any (p.proconfig)
     and has_function_privilege('authenticated', p.oid, 'EXECUTE')
     and not has_function_privilege('anon', p.oid, 'EXECUTE')) = 3
  and (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname in ('is_member', 'is_owner') and p.provolatile = 's') = 2,
  :'phase' || ': the access checks keep security definer, search_path, volatility and grants');

-- The owner with only the password step, and with no aal claim.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002a1","aal":"aal1"}', false);
set role authenticated;
select (select count(*) from public.businesses where id = :'biz') = 1
  and (select count(*) from public.clients where business_id = :'biz') = 1
  and (select count(*) from public.invoices where business_id = :'biz') = 2 as aal1_reads \gset
select pg_temp.try('select public.create_business(''Undo Probe'', ''corporation'', ''BC'')') = 'ok' as aal1_creates \gset
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002a1"}', false);
set role authenticated;
select (select count(*) from public.businesses where id = :'biz') = 1 as no_claim_reads \gset
reset role;
select pg_temp.check(:'aal1_reads'::boolean = :'undone'::boolean and :'aal1_creates'::boolean = :'undone'::boolean
  and :'no_claim_reads'::boolean = :'undone'::boolean,
  case when :'undone'::boolean then 'undone: an aal1 or no-claim session reaches business data again'
       else 'reapplied: an aal1 or no-claim session is refused again' end);
delete from public.business_members where business_id in (select id from public.businesses where name = 'Undo Probe');
delete from public.businesses where name = 'Undo Probe';

-- Approval still applies either way; aal2 members still get in either way.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002a4","aal":"aal2"}', false);
set role authenticated;
select pg_temp.check((select count(*) from public.businesses where id = :'biz') = 0
  and pg_temp.try('select public.create_business(''Waiting'', ''corporation'', ''BC'')') = '42501',
  :'phase' || ': an unapproved account is still refused');
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002a2","aal":"aal2"}', false);
set role authenticated;
select pg_temp.check((select count(*) from public.businesses where id = :'biz') = 1
  and (select count(*) from public.expenses where business_id = :'biz') = 1,
  :'phase' || ': an aal2 member still reads business data');
reset role;
select set_config('request.jwt.claims', '', false);
