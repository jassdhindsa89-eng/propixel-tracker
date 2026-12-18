-- Sign-in security: a temporary lockout after repeated failed sign-ins, and a
-- log of successful sign-ins used to spot impossible travel and new countries.
--
-- The app has no service-role key. Both tables are closed to anon and
-- authenticated; the only way in is through the security definer functions
-- below, each granted to the one role that needs it.
--
-- Nothing here stores an email address or an IP address. The app sends the
-- SHA-256 hex of the lowercased, trimmed email and of the client IP.

-- Failed sign-in counters, one row per (email, IP) pair. --------------------
create table public.auth_login_attempts (
  email_hash text not null check (email_hash ~ '^[0-9a-f]{64}$'),
  ip_hash text not null check (ip_hash ~ '^[0-9a-f]{64}$'),
  failed_count integer not null default 0 check (failed_count between 0 and 5),
  first_failed_at timestamptz not null default now(),
  locked_until timestamptz,
  updated_at timestamptz not null default now(),
  primary key (email_hash, ip_hash)
);
create index auth_login_attempts_updated_at_idx on public.auth_login_attempts (updated_at);

-- Sign-in events after the password was accepted. ---------------------------
create table public.auth_login_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  email_hash text check (email_hash ~ '^[0-9a-f]{64}$'),
  ip_hash text check (ip_hash ~ '^[0-9a-f]{64}$'),
  country text check (char_length(country) <= 8),
  region text check (char_length(region) <= 64),
  city text check (char_length(city) <= 128),
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  outcome text not null check (outcome in ('allowed', 'new_country', 'blocked_impossible_travel', 'blocked_lockout')),
  distance_km double precision check (distance_km >= 0),
  speed_kmh double precision check (speed_kmh >= 0),
  user_agent text check (char_length(user_agent) <= 512),
  created_at timestamptz not null default now()
);
create index auth_login_events_user_created_idx on public.auth_login_events (user_id, created_at desc);

-- No policies: neither role reads or writes these tables directly.
alter table public.auth_login_attempts enable row level security;
alter table public.auth_login_events enable row level security;
revoke all on public.auth_login_attempts from anon, authenticated, public;
revoke all on public.auth_login_events from anon, authenticated, public;

-- Before sign-in (anon) -----------------------------------------------------
-- These two are the only public functions anon can execute. They take two
-- SHA-256 hex strings, reject anything else, touch only auth_login_attempts,
-- and return only {locked, retry_after_seconds}. They never return rows.
--
-- Residual risk: anyone with the public key can call record_login_failure
-- directly. Keying the lockout on (email, IP) means they can only lock out a
-- victim's email from an IP whose hash they know, typically their own, and
-- only for 15 minutes; the victim's own IP stays unaffected unless the
-- attacker knows it. They can also fill the table with made-up hashes; rows
-- untouched for a day are pruned on every call.

create or replace function public.login_lockout_status(p_email_hash text, p_ip_hash text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_until timestamptz;
begin
  if p_email_hash is null or p_email_hash !~ '^[0-9a-f]{64}$'
     or p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid hash' using errcode = '22023';
  end if;

  select a.locked_until into v_until
  from public.auth_login_attempts a
  where a.email_hash = p_email_hash and a.ip_hash = p_ip_hash;

  if v_until is not null and v_until > now() then
    return jsonb_build_object('locked', true,
      'retry_after_seconds', greatest(1, ceil(extract(epoch from v_until - now()))::integer));
  end if;
  return jsonb_build_object('locked', false, 'retry_after_seconds', 0);
end;
$$;

-- 5 failures within 15 minutes of the first one locks the pair for 15
-- minutes. A failure after the lock expires, or after the window has passed,
-- starts the count again at 1. The row lock makes concurrent failures count
-- correctly. src/lib/login-security.ts mirrors this in applyFailedAttempt.
create or replace function public.record_login_failure(p_email_hash text, p_ip_hash text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  r public.auth_login_attempts;
begin
  if p_email_hash is null or p_email_hash !~ '^[0-9a-f]{64}$'
     or p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid hash' using errcode = '22023';
  end if;

  insert into public.auth_login_attempts (email_hash, ip_hash, failed_count, first_failed_at, locked_until, updated_at)
  values (p_email_hash, p_ip_hash, 0, v_now, null, v_now)
  on conflict (email_hash, ip_hash) do nothing;

  select * into r
  from public.auth_login_attempts a
  where a.email_hash = p_email_hash and a.ip_hash = p_ip_hash
  for update;

  if r.locked_until is not null and r.locked_until > v_now then
    -- Already locked. The app does not try the password while locked, so
    -- leave the lock as it is rather than extending it.
    null;
  elsif r.locked_until is not null
        or r.failed_count = 0
        or r.first_failed_at <= v_now - interval '15 minutes' then
    r.failed_count := 1;
    r.first_failed_at := v_now;
    r.locked_until := null;
  else
    r.failed_count := least(r.failed_count + 1, 5);
  end if;

  if r.locked_until is null and r.failed_count >= 5 then
    r.locked_until := v_now + interval '15 minutes';
  end if;

  update public.auth_login_attempts a
  set failed_count = r.failed_count,
      first_failed_at = r.first_failed_at,
      locked_until = r.locked_until,
      updated_at = v_now
  where a.email_hash = p_email_hash and a.ip_hash = p_ip_hash;

  delete from public.auth_login_attempts a
  where a.updated_at < v_now - interval '1 day'
    and (a.locked_until is null or a.locked_until < v_now);

  if r.locked_until is not null and r.locked_until > v_now then
    return jsonb_build_object('locked', true,
      'retry_after_seconds', greatest(1, ceil(extract(epoch from r.locked_until - v_now))::integer));
  end if;
  return jsonb_build_object('locked', false, 'retry_after_seconds', 0);
end;
$$;

-- After sign-in (authenticated) ----------------------------------------------
-- These take the user and email from the caller's JWT, never from arguments.

create or replace function public.clear_login_lockout()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(auth.jwt() ->> 'email', '')));
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if v_email = '' then
    return;
  end if;
  delete from public.auth_login_attempts a
  where a.email_hash = encode(sha256(convert_to(v_email, 'UTF8')), 'hex');
end;
$$;

-- The caller's most recent successful sign-in that has a location, for the
-- travel check. Sign-ins without geo headers (local development) are logged
-- with no country and must not erase the last known location.
create or replace function public.previous_login_location()
returns table (
  country text,
  region text,
  city text,
  latitude double precision,
  longitude double precision,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.country, e.region, e.city, e.latitude, e.longitude, e.created_at
  from public.auth_login_events e
  where e.user_id = auth.uid()
    and e.outcome in ('allowed', 'new_country')
    and e.country is not null
  order by e.created_at desc
  limit 1;
$$;

create or replace function public.record_login_event(
  p_ip_hash text,
  p_outcome text,
  p_country text,
  p_region text,
  p_city text,
  p_latitude double precision,
  p_longitude double precision,
  p_distance_km double precision,
  p_speed_kmh double precision,
  p_user_agent text
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(btrim(coalesce(auth.jwt() ->> 'email', '')));
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_outcome is null or p_outcome not in ('allowed', 'new_country', 'blocked_impossible_travel') then
    raise exception 'invalid outcome' using errcode = '22023';
  end if;
  if p_ip_hash is not null and p_ip_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid hash' using errcode = '22023';
  end if;

  insert into public.auth_login_events (
    user_id, email_hash, ip_hash, country, region, city, latitude, longitude,
    outcome, distance_km, speed_kmh, user_agent
  ) values (
    v_uid,
    case when v_email = '' then null else encode(sha256(convert_to(v_email, 'UTF8')), 'hex') end,
    p_ip_hash,
    nullif(left(btrim(p_country), 8), ''),
    nullif(left(btrim(p_region), 64), ''),
    nullif(left(btrim(p_city), 128), ''),
    case when p_latitude between -90 and 90 then p_latitude end,
    case when p_longitude between -180 and 180 then p_longitude end,
    p_outcome,
    case when p_distance_km >= 0 and p_distance_km < 'Infinity'::double precision then p_distance_km end,
    case when p_speed_kmh >= 0 and p_speed_kmh < 'Infinity'::double precision then p_speed_kmh end,
    nullif(left(p_user_agent, 512), '')
  );
end;
$$;

-- Grants -------------------------------------------------------------------
revoke all on function public.login_lockout_status(text, text) from public, anon, authenticated;
revoke all on function public.record_login_failure(text, text) from public, anon, authenticated;
revoke all on function public.clear_login_lockout() from public, anon, authenticated;
revoke all on function public.previous_login_location() from public, anon, authenticated;
revoke all on function public.record_login_event(text, text, text, text, text, double precision, double precision, double precision, double precision, text) from public, anon, authenticated;

grant execute on function public.login_lockout_status(text, text) to anon;
grant execute on function public.record_login_failure(text, text) to anon;
grant execute on function public.clear_login_lockout() to authenticated;
grant execute on function public.previous_login_location() to authenticated;
grant execute on function public.record_login_event(text, text, text, text, text, double precision, double precision, double precision, double precision, text) to authenticated;
