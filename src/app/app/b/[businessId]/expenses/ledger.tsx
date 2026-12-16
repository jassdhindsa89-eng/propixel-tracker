"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { SearchIcon } from "@/components/icons";
import { itcCents, type Expense } from "@/lib/expenses";
import { money } from "@/lib/format";
import { deleteExpense } from "./actions";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const SOURCE: Record<string, string> = { document: "Receipt", manual: "Manual", import: "Imported" };

export function Ledger({ businessId, rows, year }: { businessId: string; rows: Expense[]; year: string }) {
  const [month, setMonth] = useState<number | null>(null);
  const [cat, setCat] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: "expense_date" | "vendor" | "total_cents"; dir: 1 | -1 }>({ key: "expense_date", dir: -1 });

  const cats = useMemo(() => [...new Set(rows.map((r) => r.category))].sort(), [rows]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows
      .filter((r) => month === null || +r.expense_date.slice(5, 7) === month + 1)
      .filter((r) => !cat || r.category === cat)
      .filter((r) => !s || `${r.vendor} ${r.description} ${r.notes} ${(r.total_cents / 100).toFixed(2)}`.toLowerCase().includes(s))
      .sort((a, b) => (a[sort.key] < b[sort.key] ? -1 : a[sort.key] > b[sort.key] ? 1 : 0) * sort.dir);
  }, [rows, month, cat, q, sort]);
  const cad = shown.filter((r) => r.currency === "CAD");
  const sum = (f: (r: Expense) => number) => cad.reduce((t, r) => t + f(r), 0);
  const sortBtn = (key: typeof sort.key, label: string, right = false) => (
    <button
      onClick={() => setSort((s) => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : key === "vendor" ? 1 : -1 }))}
      className={`inline-flex items-center gap-1 font-medium hover:text-slate-900 ${right ? "flex-row-reverse" : ""}`}
    >
      {label}<span className="text-slate-400">{sort.key === key ? (sort.dir === 1 ? "↑" : "↓") : ""}</span>
    </button>
  );

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Month">
          <button onClick={() => setMonth(null)} aria-pressed={month === null}
            className={`rounded-full px-3 py-1 text-sm transition ${month === null ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-slate-400"}`}>All {year}</button>
          {MONTHS.map((m, i) => (
            <button key={m} onClick={() => setMonth(month === i ? null : i)} aria-pressed={month === i}
              className={`rounded-full px-3 py-1 text-sm transition ${month === i ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-slate-400"}`}>{m}</button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
          <option value="">All categories</option>
          {cats.map((c) => <option key={c}>{c}</option>)}
        </select>
        <label className="relative ml-auto w-full sm:w-64">
          <span className="sr-only">Search expenses</span>
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" width={16} height={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search vendor, notes, amount"
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20" />
        </label>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[800px] text-sm">
          <thead className="bg-slate-50 text-left text-slate-600">
            <tr>
              <th className="px-3 py-2">{sortBtn("expense_date", "Date")}</th>
              <th className="px-3 py-2">{sortBtn("vendor", "Vendor")}</th>
              <th className="px-3 py-2 font-medium">Category</th>
              <th className="px-3 py-2 text-right font-medium">GST/HST</th>
              <th className="px-3 py-2 text-right font-medium">PST</th>
              <th className="px-3 py-2 text-right">{sortBtn("total_cents", "Total", true)}</th>
              <th className="px-3 py-2 text-right font-medium">ITC</th>
              <th className="px-3 py-2 font-medium">From</th>
              <th className="px-3 py-2"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shown.map((r) => (
              <tr key={r.id} className="transition hover:bg-slate-50">
                <td className="whitespace-nowrap px-3 py-2 tabular-nums">{r.expense_date}</td>
                <td className="max-w-56 px-3 py-2">
                  <div className="truncate font-medium">{r.vendor}</div>
                  {r.description && <div className="truncate text-xs text-slate-500">{r.description}</div>}
                </td>
                <td className="px-3 py-2 text-slate-600">{r.category}</td>
                <td className="px-3 py-2 text-right tabular-nums">{money(r.gst_cents + r.hst_cents, r.currency)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{money(r.pst_cents, r.currency)}</td>
                <td className="px-3 py-2 text-right font-medium tabular-nums">{money(r.total_cents, r.currency)}</td>
                <td className="px-3 py-2 text-right tabular-nums text-slate-600">{r.currency === "CAD" ? money(itcCents(r)) : "n/a"}</td>
                <td className="px-3 py-2 text-slate-500">{SOURCE[r.source]}</td>
                <td className="px-3 py-2 text-right">
                  {r.document_id ? (
                    <Link href={`/app/b/${businessId}/documents/${r.document_id}`} className="text-sky-700 hover:underline">Open</Link>
                  ) : (
                    <form action={deleteExpense.bind(null, businessId, r.id)}
                      onSubmit={(e) => { if (!window.confirm(`Delete ${r.vendor} ${money(r.total_cents, r.currency)}?`)) e.preventDefault(); }}>
                      <button className="rounded px-2 py-1 text-red-700 transition hover:bg-red-50">Delete</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr><td colSpan={9} className="p-8 text-center text-slate-500">{rows.length ? "Nothing matches." : `No expenses in ${year} yet.`}</td></tr>
            )}
          </tbody>
          {cad.length > 0 && (
            <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-semibold">
              <tr>
                <td className="px-3 py-2" colSpan={3}>{cad.length} expenses{shown.length !== cad.length ? " (CAD only)" : ""}</td>
                <td className="px-3 py-2 text-right tabular-nums">{money(sum((r) => r.gst_cents + r.hst_cents))}</td>
                <td className="px-3 py-2 text-right tabular-nums">{money(sum((r) => r.pst_cents))}</td>
                <td className="px-3 py-2 text-right tabular-nums">{money(sum((r) => r.total_cents))}</td>
                <td className="px-3 py-2 text-right tabular-nums">{money(sum(itcCents))}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <p className="text-xs text-slate-500">ITC is the GST/HST you can likely claim back: meals and entertainment count at 50%. It&apos;s an estimate for you and your accountant.</p>
    </section>
  );
}
