# LedgerRoll: rules for AI coding sessions

@AGENTS.md

## Product
LedgerRoll (https://ledgerroll.com), built by Pro Pixel IT (https://propixelit.ca),
is one web app replacing three Apps Script tools: invoices and AR, expenses, and
vehicle mileage. One login can hold several businesses (for example a
corporation and a sole-proprietor T2125 business). Their records never mix.
https://propixel-tracker.vercel.app stays a valid host.

## Non-negotiable security rules
- Every table that holds business data has `business_id uuid not null
  references public.businesses(id)`, row level security enabled, and
  policies that call `public.is_member(business_id)`.
- New business-data tables get isolation checks in `tests/db/isolation.sql`.
- Never use the Supabase service-role key in app code.
- Every page under `/app` calls `requireUser()` (MFA required).
- Validate all input on the server with zod. Money is stored in cents.
- Tax rates live in `public.tax_rates`, never in code.

## Commands
- `npm run lint`, `npm run typecheck`, `npm test` (unit), `npm run test:db`
  (database, needs Postgres binaries; runs as a non-root user), `npm run build`.

## Data residency
Supabase project and storage in Canada (ca-central-1). Claude API calls
process outside Canada; send only the document being read.
