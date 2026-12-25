-- Takes the admin dashboard migration (20261225000000) back out.
-- Revert the app first, then run this in the Supabase SQL editor.
--
-- Everyone gets access again, including people who were waiting, declined or
-- suspended. Account statuses, notes, the admin list and the activity log are
-- deleted, so export them first if you want to keep them. Business data is
-- not touched. It works with admins still in the list: dropping the tables
-- does not set off the check that protects the last admin.
begin;

-- The three access checks, as they were before.
create or replace function public.is_member(bid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.business_members m
    where m.business_id = bid and m.user_id = auth.uid()
  );
$$;

create or replace function public.is_owner(bid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.business_members m
    where m.business_id = bid and m.user_id = auth.uid() and m.role = 'owner'
  );
$$;

create or replace function public.create_business(
  p_name text,
  p_kind public.business_kind,
  p_province public.province
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  new_id uuid;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if (select count(*) from public.business_members where user_id = uid and role = 'owner') >= 10 then
    raise exception 'business limit reached' using errcode = '54000';
  end if;
  insert into public.businesses (name, kind, province, created_by)
  values (btrim(p_name), p_kind, p_province, uid)
  returning id into new_id;
  insert into public.business_members (business_id, user_id, role)
  values (new_id, uid, 'owner');
  return new_id;
end;
$$;

drop trigger if exists create_user_account on auth.users;
drop function
  public.my_account_status(), public.is_platform_admin(), public.admin_overview(),
  public.admin_list_accounts(text, text, integer, integer), public.admin_get_account(uuid),
  public.admin_list_businesses(text, integer, integer), public.admin_system_health(), public.admin_get_settings(),
  public.admin_list_activity(integer, integer), public.admin_set_account_status(uuid, text),
  public.admin_set_account_note(uuid, text), public.admin_set_signup_mode(text),
  public.admin_assert(), public.admin_account_facts(), public.admin_document_problem(public.documents),
  public.admin_stored_files(), public.admin_log(text, uuid, jsonb);
drop table public.admin_activity, public.platform_admins, public.platform_settings, public.user_accounts;
drop function public.create_user_account(), public.user_accounts_guard(), public.platform_admins_log(), public.admin_activity_guard(),
  public.platform_admins_guard(), public.platform_admins_guard_truncate(), public.is_last_admin(uuid);
drop type public.account_status;

commit;
