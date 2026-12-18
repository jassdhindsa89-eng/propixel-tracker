import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { todayIn } from "@/lib/business";
import { allocateTrips, formatKm, summarizeMileage } from "@/lib/cra-mileage";
import { EXPENSE_COLUMNS, summarize, type Expense } from "@/lib/expenses";
import { money } from "@/lib/format";
import { pickYear } from "@/lib/year";
import { GroupedColumns, RankedBars } from "@/components/charts";
import { quarterRange } from "@/lib/invoices";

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
  const sp = await searchParams;
  const year = pickYear(sp.year, today.slice(0, 4));
  const quarter = typeof sp.q === "string" && /^[1-4]$/.test(sp.q) ? +sp.q : 0;
  const [{ data }, { data: invs }, { data: mileRows }] = await Promise.all([
    supabase.from("expenses").select(EXPENSE_COLUMNS).eq("business_id", businessId)
      .gte("expense_date", `${year}-01-01`).lte("expense_date", `${year}-12-31`).limit(20000),
    supabase.from("invoices").select("issue_date, subtotal_cents, gst_cents, hst_cents, pst_cents, qst_cents")
      .eq("business_id", businessId).eq("status", "sent")
      .gte("issue_date", `${year}-01-01`).lte("issue_date", `${year}-12-31`).limit(20000),
    supabase.from("mileage_trips").select("id, trip_date, distance_km, province_code, created_at")
      .eq("business_id", businessId)
      .gte("trip_date", `${year}-01-01`).lte("trip_date", `${year}-12-31`).limit(8000),
  ]);
  const expenses = (data ?? []) as Expense[];
  const s = summarize(expenses);
  // Income: sent invoices by invoice date (accrual, as CRA expects for GST/HST). Drafts and void don't count.
  const income = Array(12).fill(0) as number[];
  for (const i of invs ?? []) income[+i.issue_date.slice(5, 7) - 1]! += i.subtotal_cents;
  const sales = income.reduce((a, b) => a + b, 0);
  // Business cost for profit: what you paid less the GST/HST you get back.
  const cost = s.all.total - s.all.itc;
  const profit = sales - cost;
  const yearNet = (invs ?? []).reduce((a, i) => a + i.gst_cents + i.hst_cents, 0) - s.all.itc;

  // GST/HST return worksheet for the chosen period.
  const [from, to] = quarter ? quarterRange(year, quarter) : [`${year}-01-01`, `${year}-12-31`];
  const inPeriod = (d: string) => d >= from && d <= to;
  const pSales = (invs ?? []).filter((i) => inPeriod(i.issue_date));
  const line101 = pSales.reduce((a, i) => a + i.subtotal_cents, 0);
  const line103 = pSales.reduce((a, i) => a + i.gst_cents + i.hst_cents, 0);
  const line106 = summarize(expenses.filter((e) => inPeriod(e.expense_date))).all.itc;
  const line109 = line103 - line106;
  const mileage = summarizeMileage(allocateTrips((mileRows ?? []).map((row) => ({
    id: String(row.id),
    tripDate: String(row.trip_date).slice(0, 10),
    createdAt: String(row.created_at),
    distanceKm: Number(row.distance_km),
    provinceCode: row.province_code == null ? null : String(row.province_code),
  })), biz.province));
  const base = `/app/b/${businessId}`;
  const thisYear = +today.slice(0, 4);

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 p-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Reports</h1>
          <p className="text-slate-600">{biz.name} · {year}</p>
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
          ["Income", money(sales), `${(invs ?? []).length} invoices sent, before tax`],
          ["Expenses", money(cost), "Paid, less GST/HST you get back"],
          ["Profit before income tax", money(profit), profit < 0 ? "A loss so far" : "Income less expenses"],
          [yearNet >= 0 ? "GST/HST to pay" : "GST/HST refund", money(Math.abs(yearNet)), "Collected less credits, for the year"],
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

      <Card title="Mileage allowance" note="The CRA per-kilometre allowance for this year. It is not included in the expense total above, so fuel receipts are not counted twice. A sole proprietor on Form T2125 usually claims actual vehicle costs instead, using business kilometres divided by total kilometres. An estimate for you and your accountant, not a filing.">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <dl className="grid grid-cols-3 gap-6 text-sm">
            <div><dt className="text-slate-500">Business km</dt><dd className="text-xl font-semibold tabular-nums">{formatKm(mileage.totalKm)}</dd></div>
            <div><dt className="text-slate-500">CRA allowance</dt><dd className="text-xl font-semibold tabular-nums">{money(mileage.deductibleAmount)}</dd></div>
            <div><dt className="text-slate-500">Trips</dt><dd className="text-xl font-semibold tabular-nums">{mileage.trips}</dd></div>
          </dl>
          <Link href={`${base}/mileage?year=${year}`} className="text-sm font-medium text-sky-700 hover:underline">Open the logbook</Link>
        </div>
      </Card>

      <Card title="Income and expenses by month">
        <GroupedColumns labels={MONTHS} series={[
          { name: "Income (before tax)", color: "#257de0", values: income },
          { name: "Expenses (less GST/HST credits)", color: "#f47230", values: s.months.map((m) => m.total - m.itc) },
        ]} />
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="text-slate-500"><tr><th className="py-1 pr-3 text-left font-medium" />{MONTHS.map((m) => <th key={m} className="px-2 py-1 text-right font-medium">{m.slice(0, 3)}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              <tr><td className="py-1 pr-3">Income</td>{income.map((v, i) => <td key={i} className="px-2 py-1 text-right tabular-nums">{v ? money(v) : ""}</td>)}</tr>
              <tr><td className="py-1 pr-3">Expenses</td>{s.months.map((m, i) => <td key={i} className="px-2 py-1 text-right tabular-nums">{m.total ? money(m.total - m.itc) : ""}</td>)}</tr>
              <tr className="font-semibold"><td className="py-1 pr-3">Profit</td>{income.map((v, i) => { const p = v - (s.months[i]!.total - s.months[i]!.itc); return <td key={i} className={`px-2 py-1 text-right tabular-nums ${p < 0 ? "text-red-700" : ""}`}>{v || s.months[i]!.total ? money(p) : ""}</td>; })}</tr>
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Where the money goes">
          <RankedBars items={s.categories.map((c) => ({ label: c.category, value: c.total, detail: `${c.count} expenses` }))} />
        </Card>
        <Card title="Top vendors">
          <RankedBars items={s.vendors.map((v) => ({ label: v.vendor, value: v.total, detail: `${v.count} expenses` }))} limit={8} />
        </Card>
      </div>

      <Card title="GST/HST return worksheet" note="Lines match the CRA GST/HST return (regular method). Meals and entertainment credits are counted at 50%. An estimate for you and your accountant, not a filing.">
        <nav aria-label="Period" className="mb-4 flex flex-wrap gap-1">
          {[0, 1, 2, 3, 4].map((q) => (
            <Link key={q} href={`${base}/reports?year=${year}${q ? `&q=${q}` : ""}`} aria-current={q === quarter ? "page" : undefined}
              className={`rounded-full px-3 py-1 text-sm transition ${q === quarter ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-slate-400"}`}>
              {q ? `Q${q}` : `All ${year}`}
            </Link>
          ))}
        </nav>
        <p className="mb-3 text-sm text-slate-500">{from} to {to}</p>
        <dl className="grid max-w-xl grid-cols-[3rem_1fr_auto] gap-x-4 gap-y-2 text-sm">
          <dt className="text-slate-500">101</dt><dd>Sales and other revenue</dd><dd className="text-right tabular-nums">{money(line101)}</dd>
          <dt className="text-slate-500">103</dt><dd>GST/HST collected on your invoices</dd><dd className="text-right tabular-nums">{money(line103)}</dd>
          <dt className="text-slate-500">106</dt><dd>Input tax credits on your expenses</dd><dd className="text-right tabular-nums">−{money(line106)}</dd>
          <dt className="border-t border-slate-200 pt-2 text-slate-500">109</dt>
          <dd className="border-t border-slate-200 pt-2 font-semibold">{line109 >= 0 ? "Net tax to pay" : "Refund"}</dd>
          <dd className="border-t border-slate-200 pt-2 text-right font-semibold tabular-nums">{money(Math.abs(line109))}</dd>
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
