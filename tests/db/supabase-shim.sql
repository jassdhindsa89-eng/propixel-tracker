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
