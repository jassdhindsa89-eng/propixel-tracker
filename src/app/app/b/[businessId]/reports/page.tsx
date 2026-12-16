import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { todayIn } from "@/lib/business";
import { EXPENSE_COLUMNS, summarize, type Expense } from "@/lib/expenses";
import { money } from "@/lib/format";
import { pickYear } from "@/lib/year";
import { MonthColumns, RankedBars } from "@/components/charts";

type Props = PageProps<"/app/b/[businessId]/reports">;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function Card({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="mb-4 font-semibold">{title}</h2>
      {children}
      {note && <p className="mt-3 text-xs text-slate-500">{note}</p>}
    </section>
  );
}

async function Reports({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { businessId } = await params;
  if (!z.uuid().safeParse(businessId).success) notFound();
  const { supabase } = await requireUser();
  const { data: biz } = await supabase.from("businesses").select("id, name, province").eq("id", businessId).single();
  if (!biz) notFound();
  const today = todayIn(biz.province);
  const year = pickYear((await searchParams).year, today.slice(0, 4));
  const { data } = await supabase
    .from("expenses")
    .select(EXPENSE_COLUMNS)
    .eq("business_id", businessId)
    .gte("expense_date", `${year}-01-01`)
    .lte("expense_date", `${year}-12-31`)
    .limit(20000);
  const s = summarize((data ?? []) as Expense[]);
  const base = `/app/b/${businessId}`;
  const thisYear = +today.slice(0, 4);
  const meals = s.categories.find((c) => c.category === "Meals & entertainment");

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 p-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Reports</h1>
          <p className="text-slate-600">{biz.name} · expenses for {year}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <nav aria-label="Year" className="flex gap-1 rounded-xl bg-slate-100 p-1">
            {[thisYear, thisYear - 1, thisYear - 2].map(String).map((y) => (
              <Link key={y} href={`${base}/reports?year=${y}`} aria-current={y === year ? "page" : undefined}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${y === year ? "bg-white shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>{y}</Link>
            ))}
          </nav>
          <a href={`${base}/expenses/export?year=${year}&format=xlsx`} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium transition hover:border-sky-600">Download Excel</a>
        </div>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Total spent", money(s.all.total), `${s.all.count} expenses`],
          ["GST/HST paid", money(s.all.gstHst), "On your purchases"],
          ["Input tax credits", money(s.all.itc), "Estimated, meals at 50%"],
          ["PST paid", money(s.all.pst), "Not recoverable; part of the cost"],
        ].map(([label, value, hint]) => (
          <div key={label} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-sm text-slate-500">{label}</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
            <div className="mt-1 text-xs text-slate-500">{hint}</div>
          </div>
        ))}
      </section>
      {s.otherCurrency > 0 && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          {s.otherCurrency} expenses are in another currency and are left out of these totals. Change them to the CAD amount from your statement.
        </p>
      )}

      <Card title="Spending by month">
        <MonthColumns values={s.months.map((m) => m.total)} labels={MONTHS} detail={s.months.map((m) => `${m.count} expenses`)} />
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Where the money goes">
          <RankedBars items={s.categories.map((c) => ({ label: c.category, value: c.total, detail: `${c.count} expenses` }))} />
        </Card>
        <Card title="Top vendors">
          <RankedBars items={s.vendors.map((v) => ({ label: v.vendor, value: v.total, detail: `${v.count} expenses` }))} limit={8} />
        </Card>
      </div>

      <Card title="GST/HST on purchases" note="Sales and GST collected arrive with invoices (step 4), which completes the GST/HST return worksheet. An estimate for you and your accountant, not a filing.">
        <dl className="grid max-w-lg grid-cols-[1fr_auto] gap-x-6 gap-y-2 text-sm">
          <dt>GST/HST paid on all purchases</dt><dd className="text-right tabular-nums">{money(s.all.gstHst)}</dd>
          <dt>Less 50% of GST/HST on meals and entertainment</dt><dd className="text-right tabular-nums">−{money((meals?.gstHst ?? 0) - (meals?.itc ?? 0))}</dd>
          <dt className="border-t border-slate-200 pt-2 font-semibold">Input tax credits (line 108)</dt><dd className="border-t border-slate-200 pt-2 text-right font-semibold tabular-nums">{money(s.all.itc)}</dd>
        </dl>
      </Card>

      <Card title="By category and month">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px] text-sm">
            <thead className="text-left text-slate-600">
              <tr className="border-b border-slate-200">
                <th className="py-2 pr-3 font-medium">Category</th>
                {MONTHS.map((m) => <th key={m} className="px-2 py-2 text-right font-medium">{m.slice(0, 3)}</th>)}
                <th className="px-2 py-2 text-right font-medium">Total</th>
                <th className="px-2 py-2 text-right font-medium">ITC</th>
                <th className="py-2 pl-2 text-right font-medium">PST</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {s.categories.map((c) => (
                <tr key={c.category} className="hover:bg-slate-50">
                  <td className="py-2 pr-3">{c.category}</td>
                  {c.months.map((v, i) => <td key={i} className="px-2 py-2 text-right tabular-nums text-slate-600">{v ? money(v) : ""}</td>)}
                  <td className="px-2 py-2 text-right font-medium tabular-nums">{money(c.total)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{money(c.itc)}</td>
                  <td className="py-2 pl-2 text-right tabular-nums">{money(c.pst)}</td>
                </tr>
              ))}
              {s.categories.length === 0 && <tr><td colSpan={16} className="py-6 text-center text-slate-500">No expenses in {year} yet.</td></tr>}
            </tbody>
            {s.categories.length > 0 && (
              <tfoot className="border-t-2 border-slate-200 font-semibold">
                <tr>
                  <td className="py-2 pr-3">Total</td>
                  {s.months.map((m, i) => <td key={i} className="px-2 py-2 text-right tabular-nums">{m.total ? money(m.total) : ""}</td>)}
                  <td className="px-2 py-2 text-right tabular-nums">{money(s.all.total)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{money(s.all.itc)}</td>
                  <td className="py-2 pl-2 text-right tabular-nums">{money(s.all.pst)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </Card>
    </main>
  );
}

export default function ReportsPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-6xl p-6"><div className="h-8 w-40 animate-pulse rounded bg-slate-200" /></main>}>
      <Reports params={params} searchParams={searchParams} />
    </Suspense>
  );
}
