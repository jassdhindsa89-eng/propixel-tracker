import { Suspense } from "react";
import Link from "next/link";
import { loadBusiness } from "@/lib/page-business";
import { AGING, agingBucket, invoiceState } from "@/lib/invoices";
import { money } from "@/lib/format";
import { PlusIcon, UploadIcon } from "@/components/icons";
import { InvoiceList, type InvoiceRow } from "./invoice-list";
import { syncStripePayments } from "@/lib/stripe-pay";

type Props = PageProps<"/app/b/[businessId]/invoices">;

async function Invoices({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { businessId } = await params;
  const { filter } = await searchParams;
  const { supabase, today } = await loadBusiness(businessId);
  // Pick up card payments made through Stripe since the last look.
  await syncStripePayments(supabase, businessId);
  const [{ data: invs }, { data: bal }] = await Promise.all([
    supabase.from("invoices").select("id, invoice_number, issue_date, due_date, status, total_cents, clients(name)").eq("business_id", businessId).order("issue_date", { ascending: false }).limit(2000),
    supabase.from("invoice_balances").select("invoice_id, balance_cents").eq("business_id", businessId),
  ]);
  const balances = new Map((bal ?? []).map((b) => [b.invoice_id, b.balance_cents as number]));
  const rows: InvoiceRow[] = (invs ?? []).map((i) => {
    const c = Array.isArray(i.clients) ? i.clients[0] : i.clients;
    const balance = balances.get(i.id) ?? i.total_cents;
    return { id: i.id, number: i.invoice_number, client: c?.name ?? "", issue: i.issue_date, due: i.due_date, total: i.total_cents, balance, state: invoiceState(i.status, balance, i.due_date, today) };
  });
  const owed = rows.filter((r) => r.state === "outstanding" || r.state === "overdue");
  const aging = AGING.map(() => 0);
  for (const r of owed) aging[agingBucket(r.due, today)]! += r.balance;
  const totalOwed = owed.reduce((s, r) => s + r.balance, 0);
  const base = `/app/b/${businessId}/invoices`;

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 p-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Invoices</h1>
          <p className="text-slate-600">Bill clients and track who owes you.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`${base}/import`} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50">
            <UploadIcon /> Import from PDF
          </Link>
          <Link href={`${base}/new`} className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 font-semibold text-white shadow-sm transition hover:bg-sky-800">
            <PlusIcon /> New invoice
          </Link>
        </div>
      </header>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">Money owed to you</h2>
          <span className="text-2xl font-semibold tabular-nums">{money(totalOwed)}</span>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-5">
          {AGING.map((label, i) => (
            <div key={label} className={`rounded-lg p-3 ${i === 0 ? "bg-slate-50" : aging[i] ? "bg-red-50" : "bg-slate-50"}`}>
              <div className="text-xs text-slate-500">{label}</div>
              <div className={`mt-1 font-semibold tabular-nums ${i > 0 && aging[i] ? "text-red-700" : ""}`}>{money(aging[i]!)}</div>
            </div>
          ))}
        </div>
      </section>

      <InvoiceList businessId={businessId} rows={rows} initial={typeof filter === "string" ? filter : "all"} />
    </main>
  );
}

export default function InvoicesPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-6xl p-6"><div className="h-8 w-40 animate-pulse rounded bg-slate-200" /></main>}>
      <Invoices params={params} searchParams={searchParams} />
    </Suspense>
  );
}
