"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { SearchIcon } from "@/components/icons";
import { deleteDocument } from "./actions";

export type Row = { id: string; vendor: string; date: string; amount: string; status: string; error: string | null; category: string };

const STATUS: Record<string, [string, string]> = {
  uploaded: ["Uploading", "bg-slate-100 text-slate-700"],
  needs_review: ["Needs review", "bg-amber-100 text-amber-800"],
  confirmed: ["Saved", "bg-emerald-100 text-emerald-800"],
  failed: ["Failed", "bg-red-100 text-red-700"],
};
const FILTERS = [
  ["all", "All"],
  ["needs_review", "Needs review"],
  ["confirmed", "Saved"],
  ["failed", "Problems"],
] as const;
type Filter = (typeof FILTERS)[number][0];

export function DocumentList({ businessId, rows, initial }: { businessId: string; rows: Row[]; initial: string }) {
  const [filter, setFilter] = useState<Filter>(FILTERS.some(([f]) => f === initial) ? (initial as Filter) : "all");
  const [q, setQ] = useState("");

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: rows.length };
    for (const r of rows) {
      const k = r.status === "uploaded" ? "failed" : r.status;
      c[k] = (c[k] ?? 0) + 1;
    }
    return c;
  }, [rows]);

  const shown = rows.filter((r) => {
    const k = r.status === "uploaded" ? "failed" : r.status;
    if (filter !== "all" && k !== filter) return false;
    const s = q.trim().toLowerCase();
    return !s || `${r.vendor} ${r.category} ${r.amount} ${r.date}`.toLowerCase().includes(s);
  });

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Filter documents" className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
          {FILTERS.map(([f, label]) => (
            <button
              key={f}
              role="tab"
              aria-selected={filter === f}
              onClick={() => setFilter(f)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${filter === f ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
            >
              {label}
              <span className="ml-1.5 tabular-nums text-xs text-slate-400">{counts[f] ?? 0}</span>
            </button>
          ))}
        </div>
        <label className="relative ml-auto w-full sm:w-64">
          <span className="sr-only">Search documents</span>
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" width={16} height={16} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search vendor, category, amount"
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm transition focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
          />
        </label>
      </div>

      <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
        {shown.map((d) => {
          const [label, cls] = STATUS[d.status] ?? [d.status, ""];
          const body = (
            <div className="flex items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <div className="truncate font-medium">{d.vendor}</div>
                <div className="truncate text-sm text-slate-500">
                  {d.date}
                  {d.category && ` · ${d.category}`}
                  {d.status === "failed" && d.error ? ` · ${d.error}` : ""}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <span className="tabular-nums">{d.amount}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>{label}</span>
              </div>
            </div>
          );
          return (
            <li key={d.id} className="animate-[fade-up_150ms_ease-out]">
              {d.status === "needs_review" || d.status === "confirmed" ? (
                <Link href={`/app/b/${businessId}/documents/${d.id}`} className="block transition hover:bg-slate-50">{body}</Link>
              ) : (
                <div className="flex items-center">
                  <div className="min-w-0 flex-1">{body}</div>
                  {/* Unfinished or failed uploads can only be removed. */}
                  <form action={deleteDocument.bind(null, d.id)} className="pr-4">
                    <button className="rounded-lg px-2 py-1 text-sm text-red-700 transition hover:bg-red-50">Remove</button>
                  </form>
                </div>
              )}
            </li>
          );
        })}
        {shown.length === 0 && (
          <li className="p-8 text-center text-slate-500">{rows.length === 0 ? "No documents yet. Add your first one above." : "Nothing matches."}</li>
        )}
      </ul>
    </section>
  );
}
