-- Takes the two-step session migration (20261226000000) back out.
-- Run this in the Supabase SQL editor. The app does not need to change.
--
-- is_member(), is_owner() and create_business() go back to the versions from
-- 20261225000000_admin_dashboard.sql: membership and an approved account, with
-- no check on the session's sign-in level. No data is touched.
--
-- To take out the admin dashboard as well, run this first, then
-- admin-dashboard-undo.sql.
--
-- 20261225000000_admin_dashboard.sql also replaces these three functions. If
-- it is ever applied again, apply 20261226000000 again afterwards.
begin;

create or replace function public.is_member(bid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.business_members m
    join public.user_accounts a on a.user_id = m.user_id and a.status = 'approved'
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
    join public.user_accounts a on a.user_id = m.user_id and a.status = 'approved'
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
  if not exists (select 1 from public.user_accounts a where a.user_id = uid and a.status = 'approved') then
    raise exception 'account not approved' using errcode = '42501';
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

commit;
