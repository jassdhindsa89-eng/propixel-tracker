# Two-step session in the database access checks

`supabase/migrations/20261226000000_two_step_session_checks.sql` makes
`public.is_member()`, `public.is_owner()` and `public.create_business()`
require a session that passed two-step sign-in (`aal2`), as well as
membership and an approved account. A session with only the password step
(`aal1`), or with no `aal` claim, gets no business data from the database,
whichever way it connects. `public.is_platform_admin()` already worked this
way.

Every business table's policies, the `documents` storage bucket (its policies
look through `public.documents`), the `invoice_balances` view (it runs as the
caller) and `save_invoice()` / `set_invoice_status()` all go through these
checks, so they are covered without further changes.

These are unchanged on purpose, because they run before the authenticator
code is entered and only touch the caller's own sign-in records or status:
`login_lockout_status`, `record_login_failure`, `clear_login_lockout`,
`previous_login_location`, `record_login_event` and `my_account_status`.
`tax_rate_on` and `tax_rates` hold public tax rates, not business data.

## Go-live order

1. Run the migration in the Supabase SQL editor.
2. Merge. No app change is needed.

The migration can go first because the app already sends every session that
has not passed two-step to `/mfa` before any page under `/app` (see
`requireUser()` in `src/lib/auth.ts`). Sign-in, `/mfa` enrolment and
challenge, password reset and the sign-in checks don't read business data,
so they keep working at `aal1`.

## Rollback

Run [two-step-session-checks-undo.sql](two-step-session-checks-undo.sql) in
the SQL editor. It puts the three functions back as
`20261225000000_admin_dashboard.sql` left them (membership and an approved
account). No data changes and the app does not need to change. To take out the
admin dashboard too, run this undo first, then
[admin-dashboard-undo.sql](admin-dashboard-undo.sql).

`20261225000000_admin_dashboard.sql` also replaces these three functions. If
it is ever applied again, apply this migration again afterwards.

## Tests

`tests/db/two-step.sql` covers `aal1`, missing and empty `aal` claims, `aal2`
members and owners, `aal2` non-members and `aal2` accounts that are not
approved. `tests/db/run.sh` also applies the undo, checks that the previous
behaviour returns, and applies the migration again.
