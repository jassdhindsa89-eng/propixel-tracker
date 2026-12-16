-- Step 3: expenses ledger.
-- One row per business expense. Rows come from three places:
--   document: kept in step with a confirmed receipt or bill by a trigger
--             (users change these by editing the document, never directly)
--   manual:   typed in by the user
--   import:   loaded from a spreadsheet
-- Money is in cents.

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  document_id uuid unique references public.documents(id) on delete cascade,
  source text not null check (source in ('document', 'manual', 'import')),
  expense_date date not null,
  vendor text not null check (char_length(vendor) between 1 and 120),
  description text not null default '' check (char_length(description) <= 200),
  category text not null check (char_length(category) between 1 and 60),
  currency text not null default 'CAD' check (currency ~ '^[A-Z]{3}$'),
  subtotal_cents bigint check (subtotal_cents >= 0),
  gst_cents bigint not null default 0 check (gst_cents >= 0),
  hst_cents bigint not null default 0 check (hst_cents >= 0),
  pst_cents bigint not null default 0 check (pst_cents >= 0),
  qst_cents bigint not null default 0 check (qst_cents >= 0),
  tip_cents bigint not null default 0 check (tip_cents >= 0),
  total_cents bigint not null check (total_cents >= 0),
  payment_method text not null default '' check (char_length(payment_method) <= 60),
  notes text not null default '' check (char_length(notes) <= 500),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((source = 'document') = (document_id is not null))
);
create index expenses_business_date on public.expenses (business_id, expense_date desc);

alter table public.expenses enable row level security;
create policy expenses_select on public.expenses
  for select to authenticated using (public.is_member(business_id));
-- Users only write their own manual and imported rows. Document rows are
-- written by documents_to_expense() below.
create policy expenses_insert on public.expenses
  for insert to authenticated with check (public.is_member(business_id) and document_id is null and source <> 'document');
create policy expenses_update on public.expenses
  for update to authenticated
  using (public.is_member(business_id) and document_id is null)
  with check (public.is_member(business_id) and document_id is null and source <> 'document');
create policy expenses_delete on public.expenses
  for delete to authenticated using (public.is_member(business_id) and document_id is null);

revoke all on public.expenses from anon;
grant select, insert, update, delete on public.expenses to authenticated;

create function public.expenses_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.created_at := now();
  else
    new.business_id := old.business_id;
    new.document_id := old.document_id;
    new.source := old.source;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger expenses_guard before insert or update on public.expenses
  for each row execute function public.expenses_guard();

-- Keep the ledger in step with confirmed receipts and bills. Runs as the
-- table owner so users cannot write document rows themselves; it only acts
-- on a document row the user was already allowed to change (RLS on
-- documents), and copies that document's own business_id.
create function public.documents_to_expense()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  c jsonb := new.confirmed;
begin
  if new.status <> 'confirmed' or c is null or c->>'document_kind' = 'sales_invoice' then
    delete from public.expenses where document_id = new.id;
    return null;
  end if;
  insert into public.expenses as e (
    business_id, document_id, source, expense_date, vendor, description, category, currency,
    subtotal_cents, gst_cents, hst_cents, pst_cents, qst_cents, tip_cents, total_cents,
    payment_method, notes, created_by
  ) values (
    new.business_id, new.id, 'document', (c->>'document_date')::date,
    left(coalesce(nullif(c->>'vendor', ''), 'Unknown'), 120),
    left(coalesce(c->>'description', ''), 200),
    left(coalesce(nullif(c->>'category', ''), 'Other'), 60),
    coalesce(nullif(c->>'currency', ''), 'CAD'),
    (c->>'subtotal_cents')::bigint,
    coalesce((c->>'gst_cents')::bigint, 0), coalesce((c->>'hst_cents')::bigint, 0),
    coalesce((c->>'pst_cents')::bigint, 0), coalesce((c->>'qst_cents')::bigint, 0),
    coalesce((c->>'tip_cents')::bigint, 0), coalesce((c->>'total_cents')::bigint, 0),
    left(coalesce(c->>'payment_method', ''), 60), left(coalesce(c->>'notes', ''), 500),
    new.created_by
  )
  on conflict (document_id) do update set
    expense_date = excluded.expense_date, vendor = excluded.vendor, description = excluded.description,
    category = excluded.category, currency = excluded.currency, subtotal_cents = excluded.subtotal_cents,
    gst_cents = excluded.gst_cents, hst_cents = excluded.hst_cents, pst_cents = excluded.pst_cents,
    qst_cents = excluded.qst_cents, tip_cents = excluded.tip_cents, total_cents = excluded.total_cents,
    payment_method = excluded.payment_method, notes = excluded.notes;
  return null;
end;
$$;
revoke all on function public.documents_to_expense() from public;
create trigger documents_to_expense after insert or update of status, confirmed on public.documents
  for each row execute function public.documents_to_expense();

-- Bring in receipts and bills confirmed before this migration.
update public.documents set confirmed = confirmed where status = 'confirmed';
