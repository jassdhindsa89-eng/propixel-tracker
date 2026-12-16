"use client";
import { useState } from "react";
import Link from "next/link";
import { SearchIcon } from "@/components/icons";
import type { InvoiceState } from "@/lib/invoices";
import { money } from "@/lib/format";
import { StatusBadge } from "./status-badge";

export type InvoiceRow = { id: string; number: string; client: string; issue: string; due: string; total: number; balance: number; state: InvoiceState };
const FILTERS = [["all", "All"], ["unpaid", "Unpaid"], ["overdue", "Overdue"], ["draft", "Drafts"], ["paid", "Paid"]] as const;
type F = (typeof FILTERS)[number][0];
const match = (f: F, s: InvoiceState) => f === "all" || (f === "unpaid" ? s === "outstanding" || s === "overdue" : s === f);

export function InvoiceList({ businessId, rows, initial }: { businessId: string; rows: InvoiceRow[]; initial: string }) {
  const [f, setF] = useState<F>(FILTERS.some(([k]) => k === initial) ? (initial as F) : "all");
  const [q, setQ] = useState("");
  const s = q.trim().toLowerCase();
  const shown = rows.filter((r) => match(f, r.state) && (!s || `${r.number} ${r.client}`.toLowerCase().includes(s)));
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
          {FILTERS.map(([k, label]) => (
            <button key={k} role="tab" aria-selected={f === k} onClick={() => setF(k)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${f === k ? "bg-white shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
              {label}<span className="ml-1.5 text-xs text-slate-400">{rows.filter((r) => match(k, r.state)).length}</span>
            </button>
          ))}
        </div>
        <label className="relative ml-auto w-full sm:w-64">
          <span className="sr-only">Search invoices</span>
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" width={16} height={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search number or client"
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20" />
        </label>
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[700px] text-sm">
          <thead className="bg-slate-50 text-left text-slate-600">
            <tr><th className="px-3 py-2 font-medium">Number</th><th className="px-3 py-2 font-medium">Client</th><th className="px-3 py-2 font-medium">Date</th>
              <th className="px-3 py-2 font-medium">Due</th><th className="px-3 py-2 text-right font-medium">Total</th><th className="px-3 py-2 text-right font-medium">Balance</th><th className="px-3 py-2 font-medium">Status</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shown.map((r) => (
              <tr key={r.id} className="cursor-pointer transition hover:bg-slate-50">
                <td className="px-3 py-2 font-medium"><Link href={`/app/b/${businessId}/invoices/${r.id}`} className="hover:underline">{r.number}</Link></td>
                <td className="px-3 py-2">{r.client}</td>
                <td className="px-3 py-2 tabular-nums">{r.issue}</td>
                <td className={`px-3 py-2 tabular-nums ${r.state === "overdue" ? "text-red-700" : ""}`}>{r.due}</td>
                <td className="px-3 py-2 text-right tabular-nums">{money(r.total)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.state === "draft" || r.state === "void" ? "" : money(r.balance)}</td>
                <td className="px-3 py-2"><StatusBadge state={r.state} /></td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={7} className="p-8 text-center text-slate-500">{rows.length ? "Nothing matches." : "No invoices yet."}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
