import Link from "next/link";
import { AlertIcon, CheckIcon } from "@/components/icons";
import { DayColumns } from "@/components/charts";
import { getOverview, type AdminOverview } from "@/lib/admin";
import { count, duration, ONBOARDING_STEPS, plural, showDay, SIGNUP_MODE_LABEL, stepLabel } from "@/lib/admin-rules";
import { fileSize } from "@/lib/format";
import { AdminPage, Card, Tile } from "./ui";

type Item = { key: string; title: string; href: string; people: { id: string; href: string; label: string; detail: string }[]; total: number };

/** Everything that wants a person to look at it. Empty groups are left out. */
function attention(o: AdminOverview, now: Date): Item[] {
  const account = (id: string) => `/admin/accounts/${id}`;
  return [
    {
      key: "waiting", total: o.accounts.waiting.count, href: "/admin/accounts?filter=pending",
      title: `${plural(o.accounts.waiting.count, "account is", "accounts are")} waiting for approval`,
      people: o.accounts.waiting.first.map((a) => ({ id: a.id, href: account(a.id), label: a.email ?? "No email", detail: `signed up ${duration(a.since, now)} ago` })),
    },
    {
      key: "lockouts", total: o.lockouts.count, href: "/admin/health",
      title: `${plural(o.lockouts.count, "account has", "accounts have")} unusual sign-in trouble`,
      people: o.lockouts.first.map((a) => ({
        id: a.id, href: account(a.id), label: a.email ?? "No email",
        detail: [
          a.places_locked > 0 && `locked out from ${a.places_locked} places in the last day`,
          a.travel_blocks > 0 && `${plural(a.travel_blocks, "sign-in")} blocked this week for impossible travel`,
        ].filter(Boolean).join(", "),
      })),
    },
    {
      key: "reads", total: o.failed_reads.count, href: "/admin/health",
      title: `${plural(o.failed_reads.count, "document")} couldn't be read in the last 7 days`,
      people: o.failed_reads.first.map((b) => ({ id: b.id, href: `/admin/businesses?q=${encodeURIComponent(b.name)}`, label: b.name, detail: plural(b.count, "document") })),
    },
    {
      key: "stuck", total: o.accounts.stuck.count, href: "/admin/onboarding",
      title: `${plural(o.accounts.stuck.count, "account is", "accounts are")} stuck in onboarding`,
      people: o.accounts.stuck.first.map((a) => ({
        id: a.id, href: account(a.id), label: a.email ?? "No email", detail: `waiting on “${stepLabel(a.next_step)}” for ${duration(a.since, now)}`,
      })),
    },
  ].filter((i) => i.total > 0);
}

function Attention({ items }: { items: Item[] }) {
  if (items.length === 0) {
    return (
      <p className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
        <CheckIcon className="shrink-0 text-emerald-700" /> Nothing needs your attention.
      </p>
    );
  }
  return (
    <section aria-labelledby="attention" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
      <h2 id="attention" className="flex items-center gap-2 font-semibold"><AlertIcon className="text-amber-600" /> Needs attention</h2>
      <ul className="mt-2 divide-y divide-amber-200/70">
        {items.map((i) => (
          <li key={i.key} className="py-3 last:pb-0">
            <Link href={i.href} className="font-medium hover:underline">{i.title} <span aria-hidden>→</span></Link>
            <ul className="mt-1 space-y-1 text-sm">
              {i.people.map((p) => (
                <li key={p.id} className="flex flex-wrap gap-x-2">
                  <Link href={p.href} className="break-all text-sky-800 hover:underline">{p.label}</Link>
                  <span className="text-amber-900">{p.detail}</span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}

const CHARTS = [
  { key: "signups", title: "New accounts", noun: ["account", "accounts"] },
  { key: "documents", title: "Documents read", noun: ["document", "documents"] },
  { key: "invoices", title: "Invoices created", noun: ["invoice", "invoices"] },
  { key: "emails", title: "Invoice emails sent", noun: ["email", "emails"] },
] as const;

async function Overview() {
  const o = await getOverview();
  const a = o.accounts;
  const labels = o.days.map((d) => showDay(d.day));
  return (
    <div className="space-y-6">
      <Attention items={attention(o, new Date())} />

      <section aria-label="Totals" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Tile label="Accounts" value={count(a.total)} hint={`Sign-ups: ${SIGNUP_MODE_LABEL[o.signup_mode].toLowerCase()}`} />
        <Tile label="New accounts" value={count(a.new_30d)} hint={`Last 30 days, ${count(a.new_7d)} in the last 7`} />
        <Tile label="Active accounts" value={count(a.active_30d)} hint={`Signed in within 30 days, ${count(a.active_7d)} within 7`} />
        <Tile label="Businesses" value={count(o.totals.businesses)} />
        <Tile label="Documents read" value={count(o.totals.documents_read)} />
        <Tile label="Invoices created" value={count(o.totals.invoices)} hint={`${plural(o.totals.invoice_emails, "email")} sent`} />
        <Tile label="AI tokens used" value={count(o.totals.ai_tokens)} hint="All time, in and out" />
        <Tile label="Storage used" value={fileSize(o.totals.storage_bytes)} hint="Uploaded documents" />
      </section>

      <Card title="How far accounts get" action={<Link href="/admin/onboarding" className="shrink-0 text-sm text-sky-700 hover:underline">See everyone</Link>}>
        <ol className="space-y-3">
          {ONBOARDING_STEPS.map((s, i) => {
            const n = a.steps[s.key];
            const share = a.total ? Math.round((n / a.total) * 100) : 0;
            return (
              <li key={s.key} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 text-sm sm:grid-cols-[14rem_1fr_7rem]">
                <span>{i + 1}. {s.label}</span>
                <span className="col-span-2 row-start-2 h-2 overflow-hidden rounded-full bg-slate-100 sm:col-span-1 sm:row-start-auto">
                  <span className="block h-full rounded-full bg-sky-700" style={{ width: `${share}%` }} />
                </span>
                <span className="text-right tabular-nums text-slate-600">{count(n)} ({share}%)</span>
              </li>
            );
          })}
        </ol>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {CHARTS.map((c) => {
          const values = o.days.map((d) => d[c.key]);
          return (
            <Card key={c.key} title={c.title} action={<span className="text-sm text-slate-500">{count(values.reduce((x, y) => x + y, 0))} in 30 days</span>}>
              <DayColumns values={values} labels={labels} noun={[...c.noun]} />
            </Card>
          );
        })}
      </div>

      <Card title="Plans, trials and revenue">
        <p className="text-slate-600">Billing isn&apos;t set up yet. Once plans exist, trials, paying accounts and revenue will show here.</p>
      </Card>
    </div>
  );
}

export const metadata = { title: "Overview" };

export default function AdminOverviewPage() {
  return <AdminPage title="Overview" intro="How LedgerRoll is doing. Days are in Pacific time."><Overview /></AdminPage>;
}
