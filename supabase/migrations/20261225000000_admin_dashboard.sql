-- Admin dashboard: account approval, platform admins, and an activity log.
--
-- 1. user_accounts holds one status per person: pending, approved, declined
--    or suspended. Everyone who already has an account becomes approved here,
--    so nobody loses access.
-- 2. is_member(), is_owner() and create_business() now also need an approved
--    account. Every business table, the storage bucket and the invoice
--    functions already go through those three, so a person who is not
--    approved is stopped in the database, whichever way they connect.
-- 3. platform_admins lists the people who run LedgerRoll. It is separate from
--    business_members: owning a business does not make someone an admin.
-- 4. The admin_* functions are the only way in. Each one checks that the
--    caller is an approved admin with a two-step (aal2) session, and returns
--    counts and account details only. None returns invoice amounts, clients,
--    receipts, document contents, tax numbers or IP hashes.
--
-- Run this before the app version that uses it goes live. The previous app
-- version keeps working on top of it.
--
-- ADDING THE FIRST ADMIN
-- Do this by hand in the Supabase SQL editor, after this migration has run.
-- The person must have signed up already. Never commit a real address or id.
--
--   insert into public.platform_admins (user_id)
--   select id from auth.users where email = 'you@example.com';
--
-- It should report one row. To remove an admin:
--
--   delete from public.platform_admins
--   where user_id = (select id from auth.users where email = 'you@example.com');
--
-- The last approved admin can't be removed. Add the new one first.

-- ---------------------------------------------------------------------
-- Tables. No policies and no grants: only the functions below reach them.
-- ---------------------------------------------------------------------
create type public.account_status as enum ('pending', 'approved', 'declined', 'suspended');

create table public.user_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  status public.account_status not null default 'pending',
  status_changed_at timestamptz,
  admin_note text not null default '' check (char_length(admin_note) <= 2000),
  created_at timestamptz not null default now()
);
create index user_accounts_status_idx on public.user_accounts (status);

create table public.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Exactly one row.
create table public.platform_settings (
  id boolean primary key default true check (id),
  signup_mode text not null default 'open' check (signup_mode in ('open', 'approval')),
  updated_at timestamptz not null default now()
);
insert into public.platform_settings (id) values (true);

-- Emails are copied in, and there are no foreign keys, so an entry still
-- reads correctly after the account it is about is gone.
create table public.admin_activity (
  id bigint generated always as identity primary key,
  actor_id uuid,          -- null when the change was made directly in the database
  actor_email text,
  action text not null check (action in (
    'approve', 'decline', 'suspend', 'reactivate', 'note', 'signup_mode', 'admin_added', 'admin_removed'
  )),
  target_user_id uuid,
  target_email text,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index admin_activity_target_idx on public.admin_activity (target_user_id, id desc);

alter table public.user_accounts enable row level security;
alter table public.platform_admins enable row level security;
alter table public.platform_settings enable row level security;
alter table public.admin_activity enable row level security;
revoke all on public.user_accounts, public.platform_admins, public.platform_settings, public.admin_activity
  from public, anon, authenticated;
revoke all on sequence public.admin_activity_id_seq from public, anon, authenticated;

-- The activity log only grows.
create function public.admin_activity_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'the activity log cannot be changed' using errcode = '42501';
end;
$$;
create trigger admin_activity_guard before update or delete on public.admin_activity
  for each row execute function public.admin_activity_guard();
create trigger admin_activity_guard_truncate before truncate on public.admin_activity
  for each statement execute function public.admin_activity_guard();

-- Admins are added and removed by hand, so record that here. When the whole
-- account was deleted its email is already gone, so use the one in the log.
create function public.platform_admins_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.admin_activity (actor_id, actor_email, action, target_user_id, target_email)
  select
    auth.uid(), (select u.email from auth.users u where u.id = auth.uid()), c.action, c.user_id,
    coalesce(
      (select u.email from auth.users u where u.id = c.user_id),
      (select l.target_email from public.admin_activity l
       where l.target_user_id = c.user_id and l.target_email is not null order by l.id desc limit 1)
    )
  from (values
    (1, 'admin_removed', case when tg_op <> 'INSERT' then old.user_id end),
    (2, 'admin_added', case when tg_op <> 'DELETE' then new.user_id end)
  ) as c (step, action, user_id)
  where c.user_id is not null and (tg_op <> 'UPDATE' or old.user_id <> new.user_id)
  order by c.step;
  return null;
end;
$$;
create trigger platform_admins_log after insert or delete or update of user_id on public.platform_admins
  for each row execute function public.platform_admins_log();

-- ---------------------------------------------------------------------
-- Every sign-up gets a status. The trigger comes before the backfill, so
-- someone who signs up while this runs is covered too.
-- ---------------------------------------------------------------------
create function public.create_user_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_accounts (user_id, status)
  values (
    new.id,
    case when (select s.signup_mode from public.platform_settings s) = 'approval'
      then 'pending' else 'approved' end::public.account_status
  )
  on conflict (user_id) do nothing;
  return null;
end;
$$;
create trigger create_user_account after insert on auth.users
  for each row execute function public.create_user_account();

insert into public.user_accounts (user_id, status, created_at)
select u.id, 'approved', coalesce(u.created_at, now()) from auth.users u
on conflict (user_id) do nothing;

-- However the change is made, LedgerRoll keeps at least one working admin.
-- Working means listed in platform_admins with an approved account.
create function public.is_last_admin(p_user_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.platform_admins p where p.user_id = p_user_id) then
    return false;
  end if;
  -- One change at a time (admin_set_account_status takes the same lock), so
  -- two admins removed at the same moment can't each count on the other.
  perform pg_advisory_xact_lock(hashtext('ledgerroll_account_status'));
  return (
    select coalesce(bool_or(p.user_id = p_user_id), false) and count(*) = 1
    from public.platform_admins p
    join public.user_accounts a on a.user_id = p.user_id and a.status = 'approved'
  );
end;
$$;

-- Deleting an auth user removes the user_accounts row before the
-- platform_admins row, so deletes are checked on both tables: here while the
-- status is still known, and below for a platform_admins row on its own.
create function public.user_accounts_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'approved' and public.is_last_admin(old.user_id) then
      raise exception 'this is the last admin' using errcode = 'LR002';
    end if;
    return old;
  end if;
  if old.status = 'approved' and new.status <> 'approved' and public.is_last_admin(old.user_id) then
    raise exception 'this is the last admin' using errcode = 'LR002';
  end if;
  return new;
end;
$$;
create trigger user_accounts_guard before delete or update of status on public.user_accounts
  for each row execute function public.user_accounts_guard();

create function public.platform_admins_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if public.is_last_admin(old.user_id) then
      raise exception 'this is the last admin' using errcode = 'LR002';
    end if;
    return old;
  end if;
  if new.user_id <> old.user_id and public.is_last_admin(old.user_id) then
    raise exception 'this is the last admin' using errcode = 'LR002';
  end if;
  return new;
end;
$$;
create trigger platform_admins_guard before delete or update of user_id on public.platform_admins
  for each row execute function public.platform_admins_guard();

-- Truncate skips the row triggers, and with them the log, so it is refused
-- on both tables while there is any admin.
create function public.platform_admins_guard_truncate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.platform_admins) then
    raise exception 'this would remove the last admin' using errcode = 'LR002';
  end if;
  return null;
end;
$$;
create trigger platform_admins_guard_truncate before truncate on public.platform_admins
  for each statement execute function public.platform_admins_guard_truncate();
create trigger user_accounts_guard_truncate before truncate on public.user_accounts
  for each statement execute function public.platform_admins_guard_truncate();

-- ---------------------------------------------------------------------
-- The wall: business data needs an approved account.
-- ---------------------------------------------------------------------
create or replace function public.is_member(bid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.business_members m
    join public.user_accounts a on a.user_id = m.user_id and a.status = 'approved'
    where m.business_id = bid and m.user_id = auth.uid()
  );
$$;

create or replace function public.is_owner(bid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.business_members m
    join public.user_accounts a on a.user_id = m.user_id and a.status = 'approved'
    where m.business_id = bid and m.user_id = auth.uid() and m.role = 'owner'
  );
$$;

create or replace function public.create_business(
  p_name text,
  p_kind public.business_kind,
  p_province public.province
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  new_id uuid;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if not exists (select 1 from public.user_accounts a where a.user_id = uid and a.status = 'approved') then
    raise exception 'account not approved' using errcode = '42501';
  end if;
  if (select count(*) from public.business_members where user_id = uid and role = 'owner') >= 10 then
    raise exception 'business limit reached' using errcode = '54000';
  end if;
  insert into public.businesses (name, kind, province, created_by)
  values (btrim(p_name), p_kind, p_province, uid)
  returning id into new_id;
  insert into public.business_members (business_id, user_id, role)
  values (new_id, uid, 'owner');
  return new_id;
end;
$$;

-- What the app shows someone who is signed in. Only ever about the caller.
create function public.my_account_status()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select a.status::text from public.user_accounts a where a.user_id = auth.uid()), 'pending');
$$;

-- ---------------------------------------------------------------------
-- Admin check
-- ---------------------------------------------------------------------
-- True only for an approved admin whose session passed two-step sign-in.
-- Says nothing about anyone but the caller.
create function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2' and exists (
    select 1 from public.platform_admins p
    join public.user_accounts a on a.user_id = p.user_id and a.status = 'approved'
    where p.user_id = auth.uid()
  );
$$;

-- First line of every admin function below.
create function public.admin_assert()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Building blocks. Not callable by any client role.
-- ---------------------------------------------------------------------

-- One row per person with how far they got. A step counts as done from the
-- time in its column. src/lib/admin-rules.ts works out the same steps for
-- display, so change both together.
--   details_at: the business has an address, and an email or a phone number.
--     There is no record of when that was filled in, so it is the last time
--     the business was edited.
--   waiting_since: when the last thing happened that moved this person along.
create function public.admin_account_facts()
returns table (
  user_id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz,
  status public.account_status, status_changed_at timestamptz, admin_note text, business_count bigint,
  email_confirmed_at timestamptz, two_step_at timestamptz, first_business_at timestamptz,
  details_at timestamptz, first_record_at timestamptz,
  next_step text, waiting_since timestamptz, is_stuck boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with two_step as (
    select f.user_id, min(f.created_at) as at
    from auth.mfa_factors f where f.status = 'verified' group by f.user_id
  ), first_records as (
    select r.business_id, min(r.at) as at from (
      select d.business_id, min(d.created_at) as at from public.documents d group by d.business_id
      union all
      select i.business_id, min(i.created_at) from public.invoices i group by i.business_id
    ) r group by r.business_id
  ), member_of as (
    select m.user_id, count(*) as n, min(m.created_at) as first_at, min(r.at) as record_at,
      min(b.updated_at) filter (
        where btrim(b.address) <> '' and (btrim(b.email) <> '' or btrim(b.phone) <> '')
      ) as details_at
    from public.business_members m
    join public.businesses b on b.id = m.business_id
    left join first_records r on r.business_id = m.business_id
    group by m.user_id
  ), facts as (
    select u.id, u.email::text as email, u.created_at, u.last_sign_in_at,
      coalesce(a.status, 'pending') as status, a.status_changed_at, coalesce(a.admin_note, '') as admin_note,
      coalesce(m.n, 0) as n, u.email_confirmed_at, t.at as two_step_at, m.first_at, m.details_at, m.record_at,
      case
        when u.email_confirmed_at is null then 'email'
        when t.at is null then 'two_step'
        when m.first_at is null then 'business'
        when m.details_at is null then 'details'
        when m.record_at is null then 'record'
      end as next_step,
      greatest(u.created_at, u.email_confirmed_at, t.at, m.first_at, m.details_at, m.record_at, a.status_changed_at) as since
    from auth.users u
    left join public.user_accounts a on a.user_id = u.id
    left join two_step t on t.user_id = u.id
    left join member_of m on m.user_id = u.id
    where u.deleted_at is null
  )
  select f.id, f.email, f.created_at, f.last_sign_in_at, f.status, f.status_changed_at, f.admin_note, f.n,
    f.email_confirmed_at, f.two_step_at, f.first_at, f.details_at, f.record_at, f.next_step,
    case when f.next_step is not null then f.since end,
    -- Someone waiting for approval can't go past two-step, so the wait is ours, not theirs.
    f.next_step is not null and f.since < now() - interval '3 days'
      and (f.status = 'approved' or (f.status = 'pending' and f.next_step in ('email', 'two_step')))
  from facts f;
$$;

-- What went wrong with a document, or null. The text in documents.error can
-- be written by the customer, so it is matched here and never returned.
-- The two "like" lines are READ_ERRORS.disabled and READ_ERRORS.limit in
-- documents/actions.ts: the AI was off or used up, which is not a failure.
create function public.admin_document_problem(d public.documents)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when d.status = 'failed' then 'rejected'
    when d.status = 'uploaded' and d.created_at < now() - interval '1 hour' then 'unfinished'
    when d.extracted is null and d.error is not null
      and d.error not like 'AI reading is off for this business%'
      and d.error not like 'This business has used its % AI reads%' then 'unreadable'
  end;
$$;

-- Uploaded files, from what storage measured.
create function public.admin_stored_files()
returns table (business_id text, bytes bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select split_part(o.name, '/', 1),
    sum(case when o.metadata ->> 'size' ~ '^[0-9]{1,15}$' then (o.metadata ->> 'size')::bigint else 0 end)::bigint
  from storage.objects o
  where o.bucket_id = 'documents'
  group by 1;
$$;

create function public.admin_log(p_action text, p_target uuid, p_details jsonb)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  insert into public.admin_activity (actor_id, actor_email, action, target_user_id, target_email, details)
  values (
    auth.uid(), (select u.email from auth.users u where u.id = auth.uid()),
    p_action, p_target, (select u.email from auth.users u where u.id = p_target), p_details
  );
$$;

-- ---------------------------------------------------------------------
-- Admin reads
-- ---------------------------------------------------------------------
create function public.admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  tz constant text := 'America/Vancouver';
  today constant date := (now() at time zone tz)::date;
  v_accounts jsonb;
  v_totals jsonb;
  v_days jsonb;
  v_failed jsonb;
  v_lockouts jsonb;
begin
  perform public.admin_assert();

  with f as materialized (select * from public.admin_account_facts())
  select jsonb_build_object(
    'total', count(*),
    'new_7d', count(*) filter (where f.created_at > now() - interval '7 days'),
    'new_30d', count(*) filter (where f.created_at > now() - interval '30 days'),
    'active_7d', count(*) filter (where f.last_sign_in_at > now() - interval '7 days'),
    'active_30d', count(*) filter (where f.last_sign_in_at > now() - interval '30 days'),
    'steps', jsonb_build_object(
      'email', count(f.email_confirmed_at), 'two_step', count(f.two_step_at),
      'business', count(f.first_business_at), 'details', count(f.details_at), 'record', count(f.first_record_at)
    ),
    -- Unconfirmed sign-ups are left out until the person proves the address is theirs.
    'waiting', jsonb_build_object(
      'count', count(*) filter (where f.status = 'pending' and f.email_confirmed_at is not null),
      'first', (select coalesce(jsonb_agg(x), '[]') from (
        select g.user_id as id, g.email, g.created_at as since from f g
        where g.status = 'pending' and g.email_confirmed_at is not null order by g.created_at limit 5) x)
    ),
    'stuck', jsonb_build_object(
      'count', count(*) filter (where f.is_stuck),
      'first', (select coalesce(jsonb_agg(x), '[]') from (
        select g.user_id as id, g.email, g.next_step, g.waiting_since as since from f g
        where g.is_stuck order by g.waiting_since limit 5) x)
    )
  ) into v_accounts from f;

  select jsonb_build_object(
    'businesses', (select count(*) from public.businesses),
    'documents_read', (select count(*) from public.documents d where d.extracted is not null),
    'invoices', (select count(*) from public.invoices),
    'invoice_emails', (select count(*) from public.invoice_emails),
    'ai_tokens', (select coalesce(sum(a.input_tokens::bigint + a.output_tokens), 0) from public.ai_usage a),
    'storage_bytes', (select coalesce(sum(s.bytes), 0) from public.admin_stored_files() s)
  ) into v_totals;

  with days as (
    select generate_series(today - 29, today, interval '1 day')::date as day
  ), signups as (
    select (u.created_at at time zone tz)::date as day, count(*) as n
    from auth.users u where u.deleted_at is null and u.created_at > now() - interval '31 days' group by 1
  ), docs as (
    select (d.created_at at time zone tz)::date as day, count(*) as n
    from public.documents d where d.extracted is not null and d.created_at > now() - interval '31 days' group by 1
  ), inv as (
    select (i.created_at at time zone tz)::date as day, count(*) as n
    from public.invoices i where i.created_at > now() - interval '31 days' group by 1
  ), mail as (
    select (e.created_at at time zone tz)::date as day, count(*) as n
    from public.invoice_emails e where e.created_at > now() - interval '31 days' group by 1
  )
  select jsonb_agg(jsonb_build_object(
    'day', days.day, 'signups', coalesce(signups.n, 0), 'documents', coalesce(docs.n, 0),
    'invoices', coalesce(inv.n, 0), 'emails', coalesce(mail.n, 0)
  ) order by days.day) into v_days
  from days
  left join signups using (day) left join docs using (day) left join inv using (day) left join mail using (day);

  with bad as (
    select b.id, b.name, count(*) as n from public.documents d join public.businesses b on b.id = d.business_id
    where d.created_at > now() - interval '7 days' and public.admin_document_problem(d) is not null
    group by b.id
  )
  select jsonb_build_object(
    'count', coalesce(sum(bad.n), 0),
    'first', (select coalesce(jsonb_agg(x), '[]') from (
      select bad.id, bad.name, bad.n as count from bad order by bad.n desc, bad.name limit 5) x)
  ) into v_failed from bad;

  -- Unusual: one account locked from two or more places in a day, or a
  -- sign-in blocked this week for coming from too far away too soon.
  with locks as (
    select l.email_hash, count(*) as n from public.auth_login_attempts l
    where l.locked_until > now() - interval '1 day' group by l.email_hash having count(*) >= 2
  ), travel as (
    select e.user_id, count(*) as n from public.auth_login_events e
    where e.outcome = 'blocked_impossible_travel' and e.created_at > now() - interval '7 days' group by e.user_id
  ), odd as (
    select u.id, u.email::text as email, coalesce(l.n, 0) as places_locked, coalesce(t.n, 0) as travel_blocks
    from auth.users u
    left join locks l on l.email_hash = encode(sha256(convert_to(lower(btrim(u.email::text)), 'UTF8')), 'hex')
    left join travel t on t.user_id = u.id
    where u.deleted_at is null and (l.n is not null or t.n is not null)
  )
  select jsonb_build_object(
    'count', count(*),
    'first', (select coalesce(jsonb_agg(x), '[]') from (select * from odd order by odd.email limit 5) x)
  ) into v_lockouts from odd;

  return jsonb_build_object(
    'accounts', v_accounts, 'totals', v_totals, 'days', v_days,
    'failed_reads', v_failed, 'lockouts', v_lockouts,
    'signup_mode', (select s.signup_mode from public.platform_settings s)
  );
end;
$$;

-- p_filter: all, a status, or an onboarding view (stuck, started, finished).
create function public.admin_list_accounts(
  p_search text default '', p_filter text default 'all', p_limit integer default 50, p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_search text := lower(btrim(coalesce(p_search, '')));
begin
  perform public.admin_assert();
  if p_filter is null or p_filter not in ('all', 'pending', 'approved', 'declined', 'suspended', 'stuck', 'started', 'finished') then
    raise exception 'unknown filter' using errcode = '22023';
  end if;
  return (
    with f as materialized (
      select * from public.admin_account_facts() x
      where v_search = '' or position(v_search in lower(coalesce(x.email, ''))) > 0
    ), picked as (
      select * from f where case p_filter
        when 'all' then true
        when 'stuck' then f.is_stuck
        when 'started' then f.next_step is not null and f.status in ('approved', 'pending')
        when 'finished' then f.next_step is null and f.status in ('approved', 'pending')
        else f.status::text = p_filter
      end
    )
    select jsonb_build_object(
      'total', (select count(*) from picked),
      'counts', (select jsonb_build_object(
        'all', count(*),
        'pending', count(*) filter (where f.status = 'pending'),
        'approved', count(*) filter (where f.status = 'approved'),
        'declined', count(*) filter (where f.status = 'declined'),
        'suspended', count(*) filter (where f.status = 'suspended'),
        'stuck', count(*) filter (where f.is_stuck),
        'started', count(*) filter (where f.next_step is not null and f.status in ('approved', 'pending')),
        'finished', count(*) filter (where f.next_step is null and f.status in ('approved', 'pending'))
      ) from f),
      'rows', (select coalesce(jsonb_agg(to_jsonb(r) - 'admin_note' - 'place' order by r.place), '[]') from (
        select picked.*, row_number() over (
          order by case when p_filter in ('stuck', 'started') then picked.waiting_since end,
            picked.created_at desc, picked.user_id
        ) as place
        from picked order by place
        limit least(greatest(coalesce(p_limit, 50), 1), 100) offset greatest(coalesce(p_offset, 0), 0)
      ) r)
    )
  );
end;
$$;

create function public.admin_get_account(p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.admin_assert();
  return (
    select to_jsonb(f) || jsonb_build_object(
      'is_self', f.user_id = auth.uid(),
      'is_admin', exists (select 1 from public.platform_admins p where p.user_id = f.user_id),
      'businesses', (
        select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'role', m.role) order by b.name), '[]')
        from public.business_members m join public.businesses b on b.id = m.business_id where m.user_id = f.user_id
      ),
      'activity', (
        select coalesce(jsonb_agg(to_jsonb(x) order by x.id desc), '[]') from (
          select l.id, l.actor_email, l.action, l.target_user_id, l.target_email, l.details, l.created_at
          from public.admin_activity l where l.target_user_id = f.user_id order by l.id desc limit 20
        ) x
      )
    )
    from public.admin_account_facts() f where f.user_id = p_user_id
  );
end;
$$;

create function public.admin_list_businesses(
  p_search text default '', p_limit integer default 50, p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_search text := lower(btrim(coalesce(p_search, '')));
begin
  perform public.admin_assert();
  return (
    with records as (
      select r.business_id, sum(r.docs) as documents, sum(r.exp) as expenses, sum(r.inv) as invoices,
        sum(r.cli) as clients, sum(r.trips) as trips, max(r.at) as last_at
      from (
        select d.business_id, count(*) as docs, 0 as exp, 0 as inv, 0 as cli, 0 as trips, max(d.updated_at) as at from public.documents d group by 1
        union all select e.business_id, 0, count(*), 0, 0, 0, max(e.updated_at) from public.expenses e group by 1
        union all select i.business_id, 0, 0, count(*), 0, 0, max(i.updated_at) from public.invoices i group by 1
        union all select c.business_id, 0, 0, 0, count(*), 0, max(c.updated_at) from public.clients c group by 1
        union all select t.business_id, 0, 0, 0, 0, count(*), max(t.updated_at) from public.mileage_trips t group by 1
      ) r group by r.business_id
    ), people as (
      select m.business_id, count(*) as members,
        jsonb_agg(jsonb_build_object('id', u.id, 'email', u.email) order by m.created_at) filter (where m.role = 'owner') as owners,
        string_agg(lower(u.email::text), ' ') filter (where m.role = 'owner') as owner_text
      from public.business_members m left join auth.users u on u.id = m.user_id group by m.business_id
    ), picked as (
      select b.id, b.name, b.province, b.created_at, coalesce(p.members, 0) as members, coalesce(p.owners, '[]') as owners,
        coalesce(r.documents, 0) as documents, coalesce(r.expenses, 0) as expenses, coalesce(r.invoices, 0) as invoices,
        coalesce(r.clients, 0) as clients, coalesce(r.trips, 0) as trips,
        greatest(b.updated_at, r.last_at) as last_activity_at
      from public.businesses b
      left join people p on p.business_id = b.id
      left join records r on r.business_id = b.id
      where v_search = '' or position(v_search in lower(b.name)) > 0 or position(v_search in coalesce(p.owner_text, '')) > 0
    )
    select jsonb_build_object(
      'total', (select count(*) from picked),
      'rows', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc, x.id), '[]') from (
        select * from picked order by picked.created_at desc, picked.id
        limit least(greatest(coalesce(p_limit, 50), 1), 100) offset greatest(coalesce(p_offset, 0), 0)
      ) x)
    )
  );
end;
$$;

create function public.admin_system_health()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  tz constant text := 'America/Vancouver';
  today constant date := (now() at time zone tz)::date;
begin
  perform public.admin_assert();
  return jsonb_build_object(
    'documents', (
      select jsonb_build_object(
        'uploaded', count(*),
        'rejected', count(*) filter (where p.problem = 'rejected'),
        'unreadable', count(*) filter (where p.problem = 'unreadable'),
        'unfinished', count(*) filter (where p.problem = 'unfinished')
      ) from (
        select public.admin_document_problem(d) as problem from public.documents d
        where d.created_at > now() - interval '30 days'
      ) p
    ),
    -- Failed attempts are deleted after a day, or as soon as the person gets
    -- in, so only the last day can be counted.
    'sign_in', (
      select jsonb_build_object(
        'failures_1d', coalesce(sum(l.failed_count) filter (where l.updated_at > now() - interval '1 day'), 0),
        'lockouts_1d', count(*) filter (where l.locked_until > now() - interval '1 day'),
        'locked_now', count(*) filter (where l.locked_until > now())
      ) from public.auth_login_attempts l
    ) || (
      select jsonb_build_object(
        'travel_blocks_30d', count(*) filter (where e.outcome = 'blocked_impossible_travel'),
        'new_country_30d', count(*) filter (where e.outcome = 'new_country')
      ) from public.auth_login_events e where e.created_at > now() - interval '30 days'
    ),
    'ai_days', (
      select jsonb_agg(jsonb_build_object('day', s.day::date, 'tokens', coalesce(a.tokens, 0), 'reads', coalesce(a.reads, 0)) order by s.day)
      from generate_series(today - 29, today, interval '1 day') as s(day)
      left join (
        select (u.created_at at time zone tz)::date as day, sum(u.input_tokens::bigint + u.output_tokens) as tokens, count(*) as reads
        from public.ai_usage u where u.created_at > now() - interval '31 days' group by 1
      ) a on a.day = s.day::date
    ),
    'ai_businesses', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.tokens desc, x.name), '[]') from (
        select b.id, b.name, sum(u.input_tokens::bigint + u.output_tokens) as tokens, count(*) as reads
        from public.ai_usage u join public.businesses b on b.id = u.business_id
        where u.created_at > now() - interval '30 days'
        group by b.id order by tokens desc, b.name limit 10
      ) x
    ),
    'storage_bytes', (select coalesce(sum(s.bytes), 0) from public.admin_stored_files() s),
    'storage_businesses', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.bytes desc, x.name), '[]') from (
        select b.id, b.name, s.bytes from public.admin_stored_files() s
        join public.businesses b on b.id::text = s.business_id
        where s.bytes > 0 order by s.bytes desc, b.name limit 10
      ) x
    )
  );
end;
$$;

create function public.admin_get_settings()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.admin_assert();
  return (select jsonb_build_object('signup_mode', s.signup_mode) from public.platform_settings s);
end;
$$;

create function public.admin_list_activity(p_limit integer default 50, p_offset integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.admin_assert();
  return jsonb_build_object(
    'total', (select count(*) from public.admin_activity),
    'rows', (select coalesce(jsonb_agg(to_jsonb(x) order by x.id desc), '[]') from (
      select l.id, l.actor_email, l.action, l.target_user_id, l.target_email, l.details, l.created_at
      from public.admin_activity l order by l.id desc
      limit least(greatest(coalesce(p_limit, 50), 1), 100) offset greatest(coalesce(p_offset, 0), 0)
    ) x)
  );
end;
$$;

-- ---------------------------------------------------------------------
-- Admin actions. Each one writes to the activity log in the same step, so
-- a change can't happen without its entry.
-- Error codes the app turns into messages:
--   LR001 own account, LR002 last admin, LR003 not possible from this status,
--   P0002 no such account.
-- ---------------------------------------------------------------------
create function public.admin_set_account_status(p_user_id uuid, p_action text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_from public.account_status;
  v_to public.account_status;
begin
  -- One change at a time, and check the caller after waiting: otherwise two
  -- admins could suspend each other at the same moment.
  perform public.admin_assert();
  perform pg_advisory_xact_lock(hashtext('ledgerroll_account_status'));
  perform public.admin_assert();

  if not exists (select 1 from auth.users u where u.id = p_user_id and u.deleted_at is null) then
    raise exception 'account not found' using errcode = 'P0002';
  end if;
  insert into public.user_accounts (user_id) values (p_user_id) on conflict (user_id) do nothing;
  select a.status into v_from from public.user_accounts a where a.user_id = p_user_id for update;

  -- Mirrored by actionsFor() in src/lib/admin-rules.ts.
  v_to := case
    when p_action = 'approve' and v_from in ('pending', 'declined') then 'approved'
    when p_action = 'decline' and v_from = 'pending' then 'declined'
    when p_action = 'suspend' and v_from = 'approved' then 'suspended'
    when p_action = 'reactivate' and v_from = 'suspended' then 'approved'
  end;
  if v_to is null then
    raise exception 'that is not possible for this account' using errcode = 'LR003';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'you cannot change your own account' using errcode = 'LR001';
  end if;

  update public.user_accounts set status = v_to, status_changed_at = now() where user_id = p_user_id;
  perform public.admin_log(p_action, p_user_id, jsonb_build_object('from', v_from, 'to', v_to));
  return v_to::text;
end;
$$;

-- The log says that the note changed, not what it says.
create function public.admin_set_account_note(p_user_id uuid, p_note text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_note text := btrim(coalesce(p_note, ''));
  v_old text;
begin
  perform public.admin_assert();
  if char_length(v_note) > 2000 then
    raise exception 'note too long' using errcode = '22023';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user_id and u.deleted_at is null) then
    raise exception 'account not found' using errcode = 'P0002';
  end if;
  insert into public.user_accounts (user_id) values (p_user_id) on conflict (user_id) do nothing;
  select a.admin_note into v_old from public.user_accounts a where a.user_id = p_user_id for update;
  if v_old = v_note then
    return;
  end if;
  update public.user_accounts set admin_note = v_note where user_id = p_user_id;
  perform public.admin_log('note', p_user_id, jsonb_build_object('cleared', v_note = ''));
end;
$$;

create function public.admin_set_signup_mode(p_mode text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_old text;
begin
  perform public.admin_assert();
  if p_mode is null or p_mode not in ('open', 'approval') then
    raise exception 'unknown sign-up mode' using errcode = '22023';
  end if;
  select s.signup_mode into v_old from public.platform_settings s for update;
  if v_old = p_mode then
    return;
  end if;
  update public.platform_settings set signup_mode = p_mode, updated_at = now();
  perform public.admin_log('signup_mode', null, jsonb_build_object('from', v_old, 'to', p_mode));
end;
$$;

-- ---------------------------------------------------------------------
-- Grants. Signed-in users may call these; the admin ones then refuse
-- anyone who is not an admin. Nothing is callable while signed out.
-- 20261222000000_harden_grants.sql repeats the second list.
-- ---------------------------------------------------------------------
revoke all on function
  public.admin_activity_guard(), public.platform_admins_log(), public.create_user_account(), public.user_accounts_guard(),
  public.is_last_admin(uuid), public.platform_admins_guard(), public.platform_admins_guard_truncate(),
  public.admin_assert(), public.admin_account_facts(), public.admin_document_problem(public.documents),
  public.admin_stored_files(), public.admin_log(text, uuid, jsonb),
  public.my_account_status(), public.is_platform_admin(), public.admin_overview(),
  public.admin_list_accounts(text, text, integer, integer), public.admin_get_account(uuid),
  public.admin_list_businesses(text, integer, integer), public.admin_system_health(), public.admin_get_settings(),
  public.admin_list_activity(integer, integer), public.admin_set_account_status(uuid, text),
  public.admin_set_account_note(uuid, text), public.admin_set_signup_mode(text)
from public, anon, authenticated;

grant execute on function
  public.my_account_status(), public.is_platform_admin(), public.admin_overview(),
  public.admin_list_accounts(text, text, integer, integer), public.admin_get_account(uuid),
  public.admin_list_businesses(text, integer, integer), public.admin_system_health(), public.admin_get_settings(),
  public.admin_list_activity(integer, integer), public.admin_set_account_status(uuid, text),
  public.admin_set_account_note(uuid, text), public.admin_set_signup_mode(text)
to authenticated;
