-- Someone who was using LedgerRoll before account approval existed.
-- tests/db/admin.sql checks that they keep full access.
insert into auth.users (id, email, created_at, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000e1', 'existing@example.com', now() - interval '90 days', now() - interval '90 days');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e1"}', false);
set role authenticated;
select public.create_business('Existing Co', 'corporation', 'BC');
insert into public.clients (business_id, name, province) select id, 'Existing client', 'BC' from public.businesses;
reset role;
