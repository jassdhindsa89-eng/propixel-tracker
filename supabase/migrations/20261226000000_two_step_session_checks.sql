-- Require a two-step session in the database access checks.
--
-- is_member(), is_owner() and create_business() now also need the caller's
-- session to have passed two-step sign-in (aal2), on top of membership and an
-- approved account. A missing aal claim counts as not two-step. This is the
-- same check is_platform_admin() already makes.
--
-- Every business table, the documents storage bucket (through the documents
-- table), the invoice_balances view (security_invoker) and the invoice
-- functions go through these three, so the database refuses business data to
-- a session that has only passed the password step, whichever way it
-- connects. The app already sends everyone to /mfa before /app.
--
-- Left as they are, because they run before the authenticator code is
-- entered and only touch the caller's own sign-in records or status:
-- login_lockout_status, record_login_failure, clear_login_lockout,
-- previous_login_location, record_login_event and my_account_status.
--
-- Signatures, security definer, search_path, volatility and grants are
-- unchanged. `create or replace` keeps the existing grants.
-- Undo: docs/two-step-session-checks-undo.sql.

create or replace function public.is_member(bid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2' and exists (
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
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2' and exists (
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
  if coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then
    raise exception 'two-step sign-in required' using errcode = '42501';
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
