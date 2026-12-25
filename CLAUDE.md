# LedgerRoll: rules for AI coding sessions

@AGENTS.md

## Product
LedgerRoll, built by Pro Pixel IT (https://propixelit.ca), is one web app
replacing three Apps Script tools: invoices and AR, expenses, and vehicle
mileage. One login can hold several businesses (for example a corporation and
a sole-proprietor T2125 business). Their records never mix.

## Domains
- https://ledgerroll.com is the main address.
- www.ledgerroll.com, ledgerroll.ca and ledgerroll.app (with or without www)
  redirect to it (HTTP 308) through Vercel's domain settings, not this repo.
- https://propixel-tracker.vercel.app still works, and so do Vercel previews.
  Allowed auth hosts are listed in `src/lib/brand.ts`.
- Supabase Auth emails (sign-up confirmation, password reset) go through
  Resend custom SMTP from no-reply@ledgerroll.com. That is set in the Supabase
  dashboard, not this repo.

## What is built
- Sign-in with MFA, password reset (`/forgot-password`, `/reset-password`),
  a login lockout, and unusual-travel sign-in checks (`src/lib/login-security.ts`).
- Supabase default grants are revoked so anon and authenticated stay least-privilege.
- Document reader: upload, an AI read, and a review screen. Phones get a camera upload.
- Expenses: a ledger, reports, and Excel/CSV export and import.
- Clients and invoices: money owed, payments, profit, and the GST/HST return
  lines. Invoices can be imported from a PDF, which also adds the client.
- Invoices get a server PDF, emailing to the client, and invoice design (the
  customer's own logo, colours and layout).
- Stripe pay links on sent invoices. These are on only for the business named
  in the env. Voiding an invoice switches its links off.
- A CRA mileage logbook with per-km allowance tiers and a CSV export.
- Final LedgerRoll "LR" logo and icons: `public/brand/` and `src/app/` icon files.

## Non-negotiable security rules
- Every table that holds business data has `business_id uuid not null
  references public.businesses(id)`, row level security enabled, and
  policies that call `public.is_member(business_id)`.
- New business-data tables get isolation checks in `tests/db/isolation.sql`.
- Never use the Supabase service-role key in app code.
- Every page under `/app` calls `requireUser()` (MFA required).
- Validate all input on the server with zod. Money is stored in cents.
- Sales tax rates (GST/HST/PST/QST) live in `public.tax_rates`, never in code.
  The CRA per-km mileage allowance is not a sales tax rate. It lives in
  `src/lib/cra-mileage.ts`.
- Never commit secrets, keys, customer data, connection details or tax
  account numbers. This repo is public.

## Tax on LedgerRoll subscriptions
Pro Pixel IT Ltd. is GST registered, effective November 6, 2026. Whether
subscriptions charge PST is not decided yet, so don't build a rule for it.

## Backups
A nightly encrypted backup is built (`.github/workflows/backup.yml`). It is not
switched on yet, because the repo variable `BACKUP_ENABLED` is not set. See
`docs/backup.md`.

## Commands
- `npm run lint`, `npm run typecheck`, `npm test` (unit), `npm run test:db`
  (database, needs Postgres binaries; runs as a non-root user), `npm run build`.

## Data residency
Supabase project and storage in Canada (ca-central-1). Claude API calls
process outside Canada; send only the document being read.
