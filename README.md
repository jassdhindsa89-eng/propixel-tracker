# Pro Pixel Tracker

Invoices and AR, expenses and vehicle mileage for Canadian small businesses,
in one app. Built with Next.js 16, Supabase (hosted in Canada) and Claude.

Status: **step 1, foundation**. Sign-in with required two-step verification,
businesses with separate books, and the province-by-province tax rate table.

## What's here

| Path | What it does |
| --- | --- |
| `supabase/migrations/` | Database: businesses, members, row level security, tax rates |
| `src/proxy.ts` | Refreshes the session and sends visitors to sign-in or MFA |
| `src/lib/auth.ts` | Server-side guard used by every `/app` page |
| `src/lib/tax.ts` | GST/HST/PST/QST arithmetic and receipt checks (unit-tested) |
| `src/app/login`, `src/app/mfa` | Sign-in and authenticator-app set-up |
| `src/app/app` | List and add businesses |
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

## Tests

```bash
npm test          # unit tests
npm run test:db   # database isolation tests (plain Postgres, non-root user)
```

## Next steps

Step 2 is the shared document reader (upload, store privately, read with
Claude, confirm screen). See the plan in the project docs.
