-- =====================================================================
--  Foundation: businesses, members, and the wall between businesses.
--
--  Every module table added later (invoices, expenses, trips, ...) must:
--    1. carry   business_id uuid not null references public.businesses(id)
--    2. enable  row level security
--    3. use     public.is_member(business_id) in its policies
--  tests/db/isolation.test.ts checks that no table is left without RLS.
-- =====================================================================

create type public.business_kind as enum ('corporation', 'sole_proprietor', 'partnership');
create type public.member_role as enum ('owner', 'member');

-- Canadian provinces and territories (ISO 3166-2:CA codes).
create type public.province as enum (
  'AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'
);

create table public.businesses (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (length(btrim(name)) between 1 and 120),
  kind          public.business_kind not null,
  province      public.province not null,
  gst_number    text check (gst_number is null or gst_number ~ '^[0-9]{9}( ?RT ?[0-9]{4})?$'),
  pst_number    text check (pst_number is null or length(pst_number) <= 40),
  qst_number    text check (qst_number is null or length(qst_number) <= 40),
  created_by    uuid not null default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.business_members (
  business_id   uuid not null references public.businesses(id) on delete cascade,
  user_id       uuid not null,
  role          public.member_role not null default 'member',
  created_at    timestamptz not null default now(),
  primary key (business_id, user_id)
);
create index business_members_user_idx on public.business_members (user_id);

-- ---------------------------------------------------------------------
-- Membership checks. SECURITY DEFINER so policies on business_members
-- itself can call them without recursing into their own RLS.
-- ---------------------------------------------------------------------
create function public.is_member(bid uuid)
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

create function public.is_owner(bid uuid)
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

revoke all on function public.is_member(uuid) from public;
revoke all on function public.is_owner(uuid) from public;
grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.is_owner(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------
alter table public.businesses enable row level security;
alter table public.business_members enable row level security;

-- Businesses: members read, owners update/delete. No direct INSERT policy:
-- new businesses go through create_business() so the owner row is written
-- in the same transaction.
create policy businesses_select on public.businesses
  for select to authenticated using (public.is_member(id));
create policy businesses_update on public.businesses
  for update to authenticated using (public.is_owner(id)) with check (public.is_owner(id));
create policy businesses_delete on public.businesses
  for delete to authenticated using (public.is_owner(id));

-- Members: anyone in the business can see who else is in it; only owners
-- add or remove people. Owners cannot remove themselves (avoids orphans).
create policy members_select on public.business_members
  for select to authenticated using (public.is_member(business_id));
create policy members_insert on public.business_members
  for insert to authenticated with check (public.is_owner(business_id));
create policy members_update on public.business_members
  for update to authenticated using (public.is_owner(business_id)) with check (public.is_owner(business_id));
create policy members_delete on public.business_members
  for delete to authenticated using (public.is_owner(business_id) and user_id <> auth.uid());

revoke all on public.businesses, public.business_members from anon;
grant select, update, delete on public.businesses to authenticated;
grant select, insert, update, delete on public.business_members to authenticated;

-- Never let a client rewrite who created a business.
create function public.businesses_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;
create trigger businesses_guard before update on public.businesses
  for each row execute function public.businesses_guard();

-- ---------------------------------------------------------------------
-- create_business(): the only way to add a business.
-- ---------------------------------------------------------------------
create function public.create_business(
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
revoke all on function public.create_business(text, public.business_kind, public.province) from public;
grant execute on function public.create_business(text, public.business_kind, public.province) to authenticated;

-- ---------------------------------------------------------------------
-- Sales tax rates: reference data, not code. One row per province per
-- effective date, so a rate change is an INSERT, never a release.
-- Current rates match TaxTips.ca (2026) and the NS cut to 14% on
-- 2025-04-01 (PwC). Older effective dates are from general knowledge:
-- confirm them against the CRA GST/HST rates table before relying on
-- them for back-dated records.
-- ---------------------------------------------------------------------
create table public.tax_rates (
  province        public.province not null,
  effective_from  date not null,
  gst             numeric(6,5) not null default 0,   -- federal GST (5%) where no HST
  hst             numeric(6,5) not null default 0,   -- combined HST where it applies
  pst             numeric(6,5) not null default 0,   -- PST / RST
  qst             numeric(6,5) not null default 0,   -- Quebec QST
  primary key (province, effective_from),
  check ((hst = 0) or (gst = 0 and pst = 0 and qst = 0))
);
alter table public.tax_rates enable row level security;
create policy tax_rates_read on public.tax_rates for select to authenticated using (true);
revoke all on public.tax_rates from anon;
grant select on public.tax_rates to authenticated;

insert into public.tax_rates (province, effective_from, gst, hst, pst, qst) values
  ('AB', '2008-01-01', 0.05, 0,    0,    0),
  ('BC', '2013-04-01', 0.05, 0,    0.07, 0),
  ('MB', '2019-07-01', 0.05, 0,    0.07, 0),
  ('NB', '2016-07-01', 0,    0.15, 0,    0),
  ('NL', '2016-07-01', 0,    0.15, 0,    0),
  ('NS', '2010-07-01', 0,    0.15, 0,    0),
  ('NS', '2025-04-01', 0,    0.14, 0,    0),
  ('NT', '2008-01-01', 0.05, 0,    0,    0),
  ('NU', '2008-01-01', 0.05, 0,    0,    0),
  ('ON', '2010-07-01', 0,    0.13, 0,    0),
  ('PE', '2016-10-01', 0,    0.15, 0,    0),
  ('QC', '2013-01-01', 0.05, 0,    0,    0.09975),
  ('SK', '2017-03-23', 0.05, 0,    0.06, 0),
  ('YT', '2008-01-01', 0.05, 0,    0,    0);

-- Rate in force for a province on a date.
create function public.tax_rate_on(p_province public.province, p_date date)
returns public.tax_rates
language sql
stable
set search_path = ''
as $$
  select * from public.tax_rates
  where province = p_province and effective_from <= p_date
  order by effective_from desc
  limit 1;
$$;
grant execute on function public.tax_rate_on(public.province, date) to authenticated;
