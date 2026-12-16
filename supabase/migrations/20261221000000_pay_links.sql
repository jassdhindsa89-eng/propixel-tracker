-- Step 4d: online card payments. Each sent invoice can have a Stripe
-- payment link for its balance. When a client pays, the app records the
-- payment once, keyed by the Stripe checkout session id.
create table public.invoice_pay_links (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  invoice_id uuid not null,
  provider text not null default 'stripe' check (provider in ('stripe')),
  link_id text not null check (char_length(link_id) between 1 and 100),
  url text not null check (char_length(url) <= 300 and url ~ '^https://'),
  amount_cents bigint not null check (amount_cents > 0),
  active boolean not null default true,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (business_id, link_id),
  foreign key (business_id, invoice_id) references public.invoices (business_id, id) on delete cascade
);
create index invoice_pay_links_open on public.invoice_pay_links (business_id, invoice_id) where active;
alter table public.invoice_pay_links enable row level security;
create policy invoice_pay_links_select on public.invoice_pay_links for select to authenticated using (public.is_member(business_id));
create policy invoice_pay_links_insert on public.invoice_pay_links for insert to authenticated
  with check (public.is_member(business_id) and created_by = auth.uid());
-- Only switching a link off is allowed (see the column grant below).
create policy invoice_pay_links_update on public.invoice_pay_links for update to authenticated
  using (public.is_member(business_id)) with check (public.is_member(business_id) and not active);
revoke all on public.invoice_pay_links from anon;
grant select, insert on public.invoice_pay_links to authenticated;
grant update (active) on public.invoice_pay_links to authenticated;

-- A payment that came from an outside service carries its id, so it is
-- never recorded twice.
alter table public.invoice_payments
  add column external_id text check (external_id is null or char_length(external_id) between 1 and 100);
create unique index invoice_payments_external on public.invoice_payments (business_id, external_id) where external_id is not null;
