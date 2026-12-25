-- Lock anon and authenticated down to the privileges the earlier migrations grant.
--
-- A fresh Supabase project grants anon and authenticated full access to every
-- new table, view, sequence and function in public. Those grants are on the
-- roles themselves, so `revoke ... from public` does not remove them, and a
-- later `grant select` does not take update or delete away. Postgres also
-- grants execute on new functions to PUBLIC, which both roles inherit.
--
-- Revoke that access, then grant back only what the schema intends. Running
-- this again leaves the same privileges. service_role is left as Supabase
-- set it; the app does not use that key.

revoke all on all tables in schema public from anon, authenticated, public;
revoke all on all sequences in schema public from anon, authenticated, public;
revoke all on all functions in schema public from anon, authenticated, public;

-- Tables. Writes that are not listed go through a security definer function.
grant select, update, delete on public.businesses to authenticated;
grant select, insert, update, delete on public.business_members to authenticated;
grant select on public.tax_rates to authenticated;
grant select, insert, update, delete on public.documents to authenticated;
grant select, insert on public.ai_usage to authenticated;
grant select, insert, update, delete on public.expenses to authenticated;
grant select, insert, update, delete on public.clients to authenticated;
grant select on public.invoices to authenticated;
grant select on public.invoice_lines to authenticated;
grant select, insert, delete on public.invoice_payments to authenticated;
grant select, insert on public.invoice_emails to authenticated;
-- Only the active flag may change. The link itself is fixed once written.
grant select, insert on public.invoice_pay_links to authenticated;
grant update (active) on public.invoice_pay_links to authenticated;

grant select on public.invoice_balances to authenticated;

-- mileage_trips is created by a later migration. Re-applying this file
-- (the isolation tests do) must put its grants back after the revoke above.
do $mileage_grants$
begin
  if to_regclass('public.mileage_trips') is not null then
    grant select, insert, update, delete on public.mileage_trips to authenticated;
  end if;
end
$mileage_grants$;

-- Callable functions. Trigger functions stay revoked, so they are not RPC
-- endpoints. The table owner can still fire them.
grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.is_owner(uuid) to authenticated;
grant execute on function public.create_business(text, public.business_kind, public.province) to authenticated;
grant execute on function public.tax_rate_on(public.province, date) to authenticated;
grant execute on function public.save_invoice(uuid, uuid, uuid, text, date, date, text, jsonb) to authenticated;
grant execute on function public.set_invoice_status(uuid, text) to authenticated;

-- Sign-in security functions come from a later migration. As with
-- mileage_trips, re-applying this file must put their grants back. The two
-- pre-sign-in functions are the only ones anon may execute.
do $login_security_grants$
begin
  if to_regprocedure('public.login_lockout_status(text, text)') is not null then
    grant execute on function public.login_lockout_status(text, text) to anon;
    grant execute on function public.record_login_failure(text, text) to anon;
    grant execute on function public.clear_login_lockout() to authenticated;
    grant execute on function public.previous_login_location() to authenticated;
    grant execute on function public.record_login_event(text, text, text, text, text, double precision, double precision, double precision, double precision, text) to authenticated;
  end if;
end
$login_security_grants$;

-- Same for the admin dashboard, which is also a later migration.
do $admin_grants$
begin
  if to_regprocedure('public.is_platform_admin()') is not null then
    grant execute on function
      public.my_account_status(), public.is_platform_admin(), public.admin_overview(),
      public.admin_list_accounts(text, text, integer, integer), public.admin_get_account(uuid),
      public.admin_list_businesses(text, integer, integer), public.admin_system_health(), public.admin_get_settings(),
      public.admin_list_activity(integer, integer), public.admin_set_account_status(uuid, text),
      public.admin_set_account_note(uuid, text), public.admin_set_signup_mode(text)
    to authenticated;
  end if;
end
$admin_grants$;

-- Future objects in public start with no anon or authenticated access.
-- Migrations that add one grant the privilege they intend.
--
-- Supabase's automatic grants are per schema. Postgres also grants execute
-- on every new function to PUBLIC, and that default is global: revoking it
-- inside a schema does not override it. The global revoke applies to the
-- migration role, not to supabase_admin, so Supabase can still create
-- functions in its own schemas.
do $defaults$
declare
  creator text;
begin
  for creator in
    select rolname
    from pg_roles
    where rolname in ('postgres', 'supabase_admin')
       or rolname = session_user
  loop
    execute format('alter default privileges for role %I in schema public revoke all on tables from anon, authenticated, public', creator);
    execute format('alter default privileges for role %I in schema public revoke all on sequences from anon, authenticated, public', creator);
    execute format('alter default privileges for role %I in schema public revoke all on functions from anon, authenticated, public', creator);
    if creator <> 'supabase_admin' then
      execute format('alter default privileges for role %I revoke execute on functions from public', creator);
    end if;
  end loop;
end
$defaults$;
