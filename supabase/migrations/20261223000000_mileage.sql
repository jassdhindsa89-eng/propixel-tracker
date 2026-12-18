-- Mileage logbook. One row per business drive.
--
-- CRA expects the date, where the trip started and ended, the business
-- purpose and the kilometres. The per-kilometre allowance is calculated in
-- the app from the published rates, so it is not stored on the row.
-- distance_km is the business kilometres claimed: a round trip typed as a
-- one-way distance is already doubled, and an odometer pair is end − start.

create table public.mileage_trips (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  trip_date date not null,
  start_location text not null check (char_length(btrim(start_location)) between 1 and 200),
  end_location text not null check (char_length(btrim(end_location)) between 1 and 200),
  purpose text not null check (char_length(btrim(purpose)) between 1 and 300),
  distance_km numeric(10, 2) not null check (distance_km > 0 and distance_km <= 100000),
  is_round_trip boolean not null default false,
  odometer_start numeric(10, 1) check (odometer_start is null or odometer_start >= 0),
  odometer_end numeric(10, 1) check (odometer_end is null or odometer_end >= 0),
  vehicle_label text check (vehicle_label is null or (char_length(btrim(vehicle_label)) between 1 and 80)),
  province_code public.province,
  client_id uuid,
  notes text check (notes is null or char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (odometer_start is null or odometer_end is null or odometer_end > odometer_start),
  -- A client of another business can never be linked. Deleting the client
  -- clears only this column (Postgres 15+).
  foreign key (business_id, client_id) references public.clients (business_id, id) on delete set null (client_id)
);

create index mileage_trips_business_date on public.mileage_trips (business_id, trip_date, created_at, id);

alter table public.mileage_trips enable row level security;

create policy mileage_trips_select on public.mileage_trips
  for select to authenticated using (public.is_member(business_id));
create policy mileage_trips_insert on public.mileage_trips
  for insert to authenticated with check (public.is_member(business_id));
create policy mileage_trips_update on public.mileage_trips
  for update to authenticated
  using (public.is_member(business_id))
  with check (public.is_member(business_id));
create policy mileage_trips_delete on public.mileage_trips
  for delete to authenticated using (public.is_member(business_id));

revoke all on public.mileage_trips from anon;
grant select, insert, update, delete on public.mileage_trips to authenticated;

-- Stamp the signed-in user and stop a trip being moved to another business.
create function public.mileage_trips_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.user_id := auth.uid();
    new.created_at := now();
    if new.user_id is null then
      raise exception 'not signed in' using errcode = '42501';
    end if;
  else
    new.business_id := old.business_id;
    new.user_id := old.user_id;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.mileage_trips_guard() from public, anon, authenticated;

create trigger mileage_trips_guard
  before insert or update on public.mileage_trips
  for each row execute function public.mileage_trips_guard();
