-- Step 4: invoices and money owed.
-- Totals and sales tax are worked out here in the database from
-- public.tax_rates, so the browser can't send a wrong total.

-- Details printed on invoices. Owners edit them on the settings page.
alter table public.businesses
  add column address text not null default '' check (char_length(address) <= 300),
  add column email text not null default '' check (char_length(email) <= 200),
  add column phone text not null default '' check (char_length(phone) <= 40),
  add column payment_terms_days integer not null default 30 check (payment_terms_days between 0 and 365),
  add column invoice_footer text not null default '' check (char_length(invoice_footer) <= 1000);

-- ---------------------------------------------------------------------
-- Clients (who you invoice)
-- ---------------------------------------------------------------------
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  email text not null default '' check (char_length(email) <= 200),
  address text not null default '' check (char_length(address) <= 300),
  province public.province,           -- where the service is supplied; drives the tax
  notes text not null default '' check (char_length(notes) <= 500),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id)
);
create index clients_business_name on public.clients (business_id, name);
alter table public.clients enable row level security;
create policy clients_select on public.clients for select to authenticated using (public.is_member(business_id));
create policy clients_insert on public.clients for insert to authenticated with check (public.is_member(business_id));
create policy clients_update on public.clients for update to authenticated using (public.is_member(business_id)) with check (public.is_member(business_id));
create policy clients_delete on public.clients for delete to authenticated using (public.is_member(business_id));
revoke all on public.clients from anon;
grant select, insert, update, delete on public.clients to authenticated;

-- ---------------------------------------------------------------------
-- Invoices. status: draft (editable) -> sent -> void. "Paid" is worked
-- out from payments, never stored.
-- ---------------------------------------------------------------------
create type public.invoice_status as enum ('draft', 'sent', 'void');

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  client_id uuid not null,
  invoice_number text not null check (char_length(btrim(invoice_number)) between 1 and 30),
  issue_date date not null,
  due_date date not null,
  status public.invoice_status not null default 'draft',
  province public.province not null,  -- place of supply used for the tax
  currency text not null default 'CAD' check (currency = 'CAD'),
  subtotal_cents bigint not null default 0 check (subtotal_cents >= 0),
  gst_cents bigint not null default 0 check (gst_cents >= 0),
  hst_cents bigint not null default 0 check (hst_cents >= 0),
  pst_cents bigint not null default 0 check (pst_cents >= 0),
  qst_cents bigint not null default 0 check (qst_cents >= 0),
  total_cents bigint not null default 0 check (total_cents >= 0),
  notes text not null default '' check (char_length(notes) <= 1000),
  sent_at timestamptz,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, invoice_number),
  unique (business_id, id),
  check (due_date >= issue_date),
  -- A client of another business can never be used.
  foreign key (business_id, client_id) references public.clients (business_id, id)
);
create index invoices_business_issue on public.invoices (business_id, issue_date desc);
alter table public.invoices enable row level security;
create policy invoices_select on public.invoices for select to authenticated using (public.is_member(business_id));
-- Inserts, edits and deletes go through save_invoice / set_invoice_status
-- below, which check membership and work out the money.
revoke all on public.invoices from anon;
grant select on public.invoices to authenticated;

create table public.invoice_lines (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  invoice_id uuid not null,
  position integer not null check (position between 1 and 200),
  description text not null check (char_length(btrim(description)) between 1 and 500),
  quantity numeric(12, 2) not null check (quantity > 0 and quantity <= 1000000),
  unit_price_cents bigint not null check (unit_price_cents >= 0 and unit_price_cents <= 100000000000),
  pst_applies boolean not null default true,
  amount_cents bigint not null check (amount_cents >= 0),
  foreign key (business_id, invoice_id) references public.invoices (business_id, id) on delete cascade
);
create index invoice_lines_invoice on public.invoice_lines (invoice_id, position);
alter table public.invoice_lines enable row level security;
create policy invoice_lines_select on public.invoice_lines for select to authenticated using (public.is_member(business_id));
revoke all on public.invoice_lines from anon;
grant select on public.invoice_lines to authenticated;

create table public.invoice_payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  invoice_id uuid not null,
  paid_on date not null,
  amount_cents bigint not null check (amount_cents > 0),
  method text not null default '' check (char_length(method) <= 60),
  note text not null default '' check (char_length(note) <= 200),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (business_id, invoice_id) references public.invoices (business_id, id) on delete cascade
);
create index invoice_payments_invoice on public.invoice_payments (invoice_id);
alter table public.invoice_payments enable row level security;
create policy invoice_payments_select on public.invoice_payments for select to authenticated using (public.is_member(business_id));
create policy invoice_payments_insert on public.invoice_payments for insert to authenticated
  with check (
    public.is_member(business_id) and created_by = auth.uid()
    and exists (select 1 from public.invoices i where i.id = invoice_id and i.business_id = invoice_payments.business_id and i.status = 'sent')
  );
create policy invoice_payments_delete on public.invoice_payments for delete to authenticated using (public.is_member(business_id));
revoke all on public.invoice_payments from anon;
grant select, insert, delete on public.invoice_payments to authenticated;

-- ---------------------------------------------------------------------
-- save_invoice: create or replace a draft with its lines, in one step.
-- Runs as the caller (RLS-free writes are granted only through this
-- function), checks membership itself, and computes all money.
-- ---------------------------------------------------------------------
create function public.save_invoice(
  p_business_id uuid,
  p_invoice_id uuid,          -- null to create
  p_client_id uuid,
  p_invoice_number text,
  p_issue_date date,
  p_due_date date,
  p_notes text,
  p_lines jsonb               -- [{description, quantity, unit_price_cents, pst_applies}]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := p_invoice_id;
  v_province public.province;
  v_rate public.tax_rates;
  v_sub bigint := 0;
  v_pst_base bigint := 0;
  v_line jsonb;
  v_pos int := 0;
  v_amount bigint;
  v_qty numeric;
  v_price bigint;
begin
  if auth.uid() is null or not public.is_member(p_business_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 200 then
    raise exception 'an invoice needs 1 to 200 lines' using errcode = '22023';
  end if;

  -- Tax follows where the client is (place of supply), else the business.
  select coalesce(c.province, b.province) into v_province
  from public.clients c join public.businesses b on b.id = c.business_id
  where c.id = p_client_id and c.business_id = p_business_id;
  if v_province is null then
    raise exception 'client not found' using errcode = '23503';
  end if;
  v_rate := public.tax_rate_on(v_province, p_issue_date);

  if v_id is null then
    insert into public.invoices (business_id, client_id, invoice_number, issue_date, due_date, province, notes, created_by)
    values (p_business_id, p_client_id, btrim(p_invoice_number), p_issue_date, p_due_date, v_province, coalesce(p_notes, ''), auth.uid())
    returning id into v_id;
  else
    update public.invoices set
      client_id = p_client_id, invoice_number = btrim(p_invoice_number), issue_date = p_issue_date,
      due_date = p_due_date, province = v_province, notes = coalesce(p_notes, ''), updated_at = now()
    where id = v_id and business_id = p_business_id and status = 'draft';
    if not found then
      raise exception 'only draft invoices can be edited' using errcode = '42501';
    end if;
    delete from public.invoice_lines where invoice_id = v_id;
  end if;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_pos := v_pos + 1;
    v_qty := (v_line->>'quantity')::numeric(12, 2);
    v_price := (v_line->>'unit_price_cents')::bigint;
    v_amount := round(v_qty * v_price);
    insert into public.invoice_lines (business_id, invoice_id, position, description, quantity, unit_price_cents, pst_applies, amount_cents)
    values (p_business_id, v_id, v_pos, btrim(v_line->>'description'), v_qty, v_price,
            coalesce((v_line->>'pst_applies')::boolean, true), v_amount);
    v_sub := v_sub + v_amount;
    if coalesce((v_line->>'pst_applies')::boolean, true) then
      v_pst_base := v_pst_base + v_amount;
    end if;
  end loop;

  update public.invoices set
    subtotal_cents = v_sub,
    gst_cents = round(v_sub * v_rate.gst),
    hst_cents = round(v_sub * v_rate.hst),
    pst_cents = round(v_pst_base * v_rate.pst),
    qst_cents = round(v_pst_base * v_rate.qst),
    total_cents = v_sub + round(v_sub * v_rate.gst) + round(v_sub * v_rate.hst)
                  + round(v_pst_base * v_rate.pst) + round(v_pst_base * v_rate.qst)
  where id = v_id;
  return v_id;
end;
$$;
revoke all on function public.save_invoice(uuid, uuid, uuid, text, date, date, text, jsonb) from public;
grant execute on function public.save_invoice(uuid, uuid, uuid, text, date, date, text, jsonb) to authenticated;

-- draft -> sent, sent -> void, or delete a draft. A sent invoice is kept
-- for the records and can only be voided.
create function public.set_invoice_status(p_invoice_id uuid, p_action text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.invoices;
begin
  select * into v_inv from public.invoices where id = p_invoice_id;
  if v_inv.id is null or auth.uid() is null or not public.is_member(v_inv.business_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_action = 'send' and v_inv.status = 'draft' then
    update public.invoices set status = 'sent', sent_at = now(), updated_at = now() where id = p_invoice_id;
  elsif p_action = 'void' and v_inv.status = 'sent' then
    update public.invoices set status = 'void', updated_at = now() where id = p_invoice_id;
  elsif p_action = 'delete' and v_inv.status = 'draft' then
    delete from public.invoices where id = p_invoice_id;
  else
    raise exception 'cannot % an invoice that is %', p_action, v_inv.status using errcode = '22023';
  end if;
end;
$$;
revoke all on function public.set_invoice_status(uuid, text) from public;
grant execute on function public.set_invoice_status(uuid, text) to authenticated;

-- Totals paid per invoice, for lists and aging.
create view public.invoice_balances with (security_invoker = true) as
  select i.id as invoice_id, i.business_id,
         coalesce(sum(p.amount_cents), 0)::bigint as paid_cents,
         (i.total_cents - coalesce(sum(p.amount_cents), 0))::bigint as balance_cents
  from public.invoices i left join public.invoice_payments p on p.invoice_id = i.id
  group by i.id;
grant select on public.invoice_balances to authenticated;

-- Business details: owners only (businesses_update policy already requires is_owner).
