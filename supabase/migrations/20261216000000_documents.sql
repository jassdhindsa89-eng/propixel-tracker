-- Step 2: shared document reader.
-- A document is an uploaded receipt, bill or invoice. The file lives in the
-- private "documents" storage bucket at <business_id>/<document_id>; this
-- table holds what the AI read from it and what the user confirmed.

-- Owners can switch AI reading off for a business.
alter table public.businesses add column ai_enabled boolean not null default true;

create type public.document_status as enum ('uploaded', 'needs_review', 'confirmed', 'failed');

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  storage_path text not null unique,
  file_name text not null check (char_length(file_name) between 1 and 200),
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  sha256 text check (sha256 ~ '^[0-9a-f]{64}$'),
  status public.document_status not null default 'uploaded',
  extracted jsonb,
  confirmed jsonb,
  error text check (char_length(error) <= 500),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (storage_path = business_id::text || '/' || id::text)
);
create index documents_business_created on public.documents (business_id, created_at desc);
create index documents_business_sha on public.documents (business_id, sha256);

alter table public.documents enable row level security;
create policy documents_select on public.documents
  for select to authenticated using (public.is_member(business_id));
create policy documents_insert on public.documents
  for insert to authenticated with check (public.is_member(business_id) and status = 'uploaded');
create policy documents_update on public.documents
  for update to authenticated using (public.is_member(business_id)) with check (public.is_member(business_id));
create policy documents_delete on public.documents
  for delete to authenticated using (public.is_member(business_id));

revoke all on public.documents from anon;
grant select, insert, update, delete on public.documents to authenticated;

-- The storage path is derived, never chosen by the client, and the owning
-- business, creator and creation time never change.
create function public.documents_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.storage_path := new.business_id::text || '/' || new.id::text;
    new.created_by := auth.uid();
    new.created_at := now();
  else
    new.business_id := old.business_id;
    new.storage_path := old.storage_path;
    new.file_name := old.file_name;
    new.mime_type := old.mime_type;
    new.size_bytes := old.size_bytes;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger documents_guard before insert or update on public.documents
  for each row execute function public.documents_guard();

-- ---------------------------------------------------------------------
-- AI usage log: one row per AI read, used for daily limits and cost.
-- Insert and read only, so a client cannot erase its usage.
-- ---------------------------------------------------------------------
create table public.ai_usage (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.businesses(id) on delete cascade,
  document_id uuid references public.documents(id) on delete set null,
  model text not null check (char_length(model) <= 80),
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
create index ai_usage_business_created on public.ai_usage (business_id, created_at desc);

alter table public.ai_usage enable row level security;
create policy ai_usage_select on public.ai_usage
  for select to authenticated using (public.is_member(business_id));
create policy ai_usage_insert on public.ai_usage
  for insert to authenticated with check (public.is_member(business_id) and created_by = auth.uid());

revoke all on public.ai_usage from anon;
grant select, insert on public.ai_usage to authenticated;

-- ---------------------------------------------------------------------
-- Private storage bucket. A file can only be written to the path of a
-- document row the user can see that is still waiting for its file, and
-- read or deleted only through a document row the user can see.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy documents_objects_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'documents'
    and exists (
      select 1 from public.documents d
      where d.storage_path = storage.objects.name and d.status = 'uploaded'
    )
  );
create policy documents_objects_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'documents'
    and exists (select 1 from public.documents d where d.storage_path = storage.objects.name)
  );
create policy documents_objects_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'documents'
    and exists (select 1 from public.documents d where d.storage_path = storage.objects.name)
  );
