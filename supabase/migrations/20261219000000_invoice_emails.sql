-- Step 4b: a record of every invoice emailed to a client.
-- Rows are written by the app after the email service accepts the message.
-- They can't be edited or deleted, so the history stays trustworthy.
create table public.invoice_emails (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  invoice_id uuid not null,
  sent_to text not null check (char_length(sent_to) between 3 and 1000),
  cc text not null default '' check (char_length(cc) <= 1000),
  subject text not null check (char_length(subject) between 1 and 200),
  provider_id text not null default '' check (char_length(provider_id) <= 100),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (business_id, invoice_id) references public.invoices (business_id, id) on delete cascade
);
create index invoice_emails_invoice on public.invoice_emails (invoice_id, created_at desc);
create index invoice_emails_business_day on public.invoice_emails (business_id, created_at);
alter table public.invoice_emails enable row level security;
create policy invoice_emails_select on public.invoice_emails for select to authenticated using (public.is_member(business_id));
create policy invoice_emails_insert on public.invoice_emails for insert to authenticated
  with check (public.is_member(business_id) and created_by = auth.uid());
revoke all on public.invoice_emails from anon;
grant select, insert on public.invoice_emails to authenticated;
