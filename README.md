# LedgerRoll

Bookkeeping, invoicing, GST/PST, and receipt expenses for Canadian small
businesses, in one app. One login can hold several businesses (for example a
corporation and a sole-proprietor T2125 business). Their records never mix.

Production: **https://ledgerroll.com**

Built by [Pro Pixel IT](https://propixelit.ca). The earlier address
https://propixel-tracker.vercel.app keeps working. A confirmation email
returns to whichever of those sites the person signed up on.

Built with Next.js, Supabase (hosted in Canada) and Claude.

## What's here

| Path | What it does |
| --- | --- |
| `supabase/migrations/` | Database: businesses, members, row level security, tax rates, invoices, expenses |
| `src/proxy.ts` | Refreshes the session and sends visitors to sign-in or MFA |
| `src/lib/auth.ts` | Server-side guard used by every `/app` page |
| `src/lib/brand.ts` | Product name, production URLs, and which sites may receive auth emails |
| `src/lib/tax.ts` | GST/HST/PST/QST arithmetic and receipt checks (unit-tested) |
| `src/app/login`, `src/app/mfa` | Sign-in, account creation, and authenticator-app set-up |
| `src/app/app` | Businesses, documents, expenses, invoices, clients, and reports |
| `src/app/admin` | Private dashboard for running LedgerRoll. See [docs/admin-dashboard.md](docs/admin-dashboard.md) |
| `tests/db/` | Proves one business can't see or change another's data |

## Run it locally

1. `npm install`
2. Create a Supabase project in **Canada (Central)**. In Authentication >
   Multi-Factor, turn on TOTP (authenticator app).
3. Apply the database: `npx supabase link --project-ref <ref>` then
   `npx supabase db push`.
4. `cp .env.example .env.local` and fill in the URL and publishable key
   from Project Settings > API.
5. `npm run dev` and open http://localhost:3000.

On the hosted project, set Authentication → URL configuration:

- Site URL: `https://ledgerroll.com`
- Redirect URLs: `https://ledgerroll.com/auth/confirm`,
  `https://www.ledgerroll.com/auth/confirm`, and
  `https://propixel-tracker.vercel.app/auth/confirm`

`supabase/config.jsonc` is the local stack only. Its site URL stays
`http://127.0.0.1:3000`.

## Tests

```bash
npm test          # unit tests
npm run test:db   # database isolation tests (plain Postgres, non-root user)
```
