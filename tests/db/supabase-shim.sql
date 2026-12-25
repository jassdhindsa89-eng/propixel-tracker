-- Minimal stand-in for the parts of Supabase the migrations rely on, so the
-- database tests run on a plain Postgres (CI, or a laptop without Docker).
-- Not used in production: Supabase provides the real versions.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;

create schema if not exists auth;
grant usage on schema auth to anon, authenticated;
grant usage on schema public to anon, authenticated;

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub', '')::uuid;
$$;
grant execute on function auth.uid() to anon, authenticated;

create or replace function auth.jwt()
returns jsonb
language sql
stable
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
$$;
grant execute on function auth.jwt() to anon, authenticated;

-- Just enough of auth.users and auth.mfa_factors for foreign keys, the sign-up
-- trigger and the admin counts. Supabase provides the real tables.
create table if not exists auth.users (
  id uuid primary key,
  email varchar(255),
  created_at timestamptz default now(),
  email_confirmed_at timestamptz,
  last_sign_in_at timestamptz,
  deleted_at timestamptz
);
create type auth.factor_status as enum ('unverified', 'verified');
create table if not exists auth.mfa_factors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status auth.factor_status not null,
  created_at timestamptz not null default now()
);

-- Storage: just enough of Supabase's storage schema for the bucket and
-- object policies in the migrations.
create schema if not exists storage;
grant usage on schema storage to anon, authenticated;
create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean default false,
  file_size_limit bigint,
  allowed_mime_types text[]
);
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets(id),
  name text not null,
  owner uuid default auth.uid(),
  created_at timestamptz default now(),
  metadata jsonb,
  unique (bucket_id, name)
);
alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.objects to authenticated;
grant select on storage.buckets to authenticated;

-- Supabase grants anon and authenticated full access to every new table,
-- view, sequence and function in public. The migrations have to revoke that
-- and grant back only what they intend. Without these defaults, a plain
-- Postgres would hide the gap.
alter default privileges for role postgres in schema public grant all on tables to anon, authenticated;
alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated;
alter default privileges for role postgres in schema public grant all on functions to anon, authenticated;
