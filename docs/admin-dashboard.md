# Admin dashboard

`/admin` is for running LedgerRoll as a whole. It is separate from `/app`,
which shows one business at a time. Only people in `public.platform_admins`
can open it. Anyone else who is fully signed in gets the normal "page not
found".

## Turn it on

1. Run `supabase/migrations/20261225000000_admin_dashboard.sql` in the
   Supabase SQL editor **before** the new app version goes live. The current
   version keeps working with it.
2. Merge and deploy.
3. Add the first admin in the SQL editor. The person must have an account:

   ```sql
   insert into public.platform_admins (user_id)
   select id from auth.users where email = 'you@example.com';
   ```

4. Open `/admin`. If you aren't fully signed in, it asks for your password
   or two-step code first, then brings you back to the page you wanted.

To change who is an admin, add the new person first, then remove the old one:

```sql
delete from public.platform_admins
where user_id = (select id from auth.users where email = 'old@example.com');
```

The database refuses to remove the last approved admin (error `LR002`),
including when their whole account is deleted. Adding and removing admins is
recorded in the activity log.

## Who can do what

| Status | Sign in | Business data |
| --- | --- | --- |
| Approved | Yes | Yes |
| Waiting for approval | Yes | No |
| Declined | Yes | No |
| Suspended | Yes | No, but everything is kept |

The database enforces this: `is_member()`, `is_owner()` and
`create_business()` need an approved account. Any new business table that uses
`is_member(business_id)` is covered without extra work.

Every new account gets its status from a trigger on `auth.users`. If the
sign-up mode is changed back to Open, people already waiting stay waiting.

## Rules for changing it

- A new `admin_*` function starts with `perform public.admin_assert();`, has
  `set search_path = ''`, and returns counts and account details only.
- Add it to the refusal list in `tests/db/admin.sql`, to the grants in the
  migration that creates it, and to `20261222000000_harden_grants.sql`. The
  tests fail if one is missed.

## Undo

To let everyone back in but keep the dashboard, set the sign-up mode to Open
and approve the accounts that are waiting. To remove it all, revert the app
and then run [admin-dashboard-undo.sql](admin-dashboard-undo.sql).
