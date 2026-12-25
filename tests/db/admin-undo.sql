-- Runs after docs/admin-dashboard-undo.sql, on the database admin.sql left
-- behind: one approved admin (f1), one person still waiting (c1).
\set ON_ERROR_STOP on
reset role;
do $$
begin
  if to_regclass('public.platform_admins') is not null or to_regclass('public.user_accounts') is not null
    or exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and (p.proname ~ '^(admin_|platform_admins_|user_accounts_)'
        or p.proname in ('is_last_admin', 'is_platform_admin', 'my_account_status', 'create_user_account'))) then
    raise exception 'FAIL: the undo left something behind';
  end if;
  raise notice 'ok   the undo removes every admin table and function with an admin present';
end $$;

-- Someone who was waiting has access again, and sign-ups and deletes still work.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","aal":"aal2"}', false);
set role authenticated;
select public.create_business('After Undo', 'corporation', 'BC');
do $$
begin
  if (select count(*) from public.businesses) <> 1 then raise exception 'FAIL: no access after the undo'; end if;
  raise notice 'ok   everyone has access again after the undo';
end $$;
reset role;
select set_config('request.jwt.claims', '', false);
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000b9', 'after-undo@example.com');
delete from auth.users where id in ('00000000-0000-0000-0000-0000000000b9', '00000000-0000-0000-0000-0000000000f1');
