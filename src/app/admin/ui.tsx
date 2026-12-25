import { Suspense } from "react";
import Link from "next/link";
import { SearchIcon } from "@/components/icons";
import { count, PAGE_SIZE, showDate, showDateTime, STATUS_LABEL, type AccountStatus, type onboarding } from "@/lib/admin-rules";

/** Shared pieces of the admin screens. */

export function AdminPage({ title, intro, children }: { title: string; intro?: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-6">
      <header>
        <h1 className="text-2xl font-semibold">{title}</h1>
        {intro && <p className="text-slate-600">{intro}</p>}
      </header>
      <Suspense fallback={<Loading />}>{children}</Suspense>
    </main>
  );
}

function Loading() {
  return (
    <div className="space-y-4" role="status" aria-label="Loading">
      <div className="h-24 animate-pulse rounded-xl bg-slate-200" />
      <div className="h-64 animate-pulse rounded-xl bg-slate-200" />
    </div>
  );
}

export function Card({ title, note, action, children }: { title: string; note?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4">
      <div className="mb-4 flex items-start justify-between gap-3">
        <h2 className="font-semibold">{title}</h2>
        {action}
      </div>
      {children}
      {note && <p className="mt-3 text-xs text-slate-500">{note}</p>}
    </section>
  );
}

export function Tile({ label, value, hint, tone = "default" }: { label: string; value: string | null; hint?: string; tone?: "default" | "warn" }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="text-sm text-slate-500">{label}</div>
      {value === null
        ? <div className="mt-1 font-medium text-slate-500">Not tracked yet</div>
        : <div className={`mt-1 text-2xl font-semibold tabular-nums ${tone === "warn" ? "text-amber-700" : ""}`}>{value}</div>}
      {hint && <div className="mt-1 text-xs text-slate-500">{hint}</div>}
    </div>
  );
}

const BADGE: Record<AccountStatus, string> = {
  pending: "bg-amber-100 text-amber-900",
  approved: "bg-emerald-100 text-emerald-800",
  declined: "bg-slate-200 text-slate-700",
  suspended: "bg-red-100 text-red-800",
};
export function StatusBadge({ status }: { status: AccountStatus }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${BADGE[status]}`}>{STATUS_LABEL[status]}</span>;
}

export function When({ at, never = "Never" }: { at: string | null; never?: string }) {
  if (!at) return <>{never}</>;
  return <time dateTime={at} title={showDateTime(at)} className="whitespace-nowrap">{showDate(at)}</time>;
}

export function ExternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-sky-700 hover:underline">
      {children}<span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

/** Five small marks, filled in for the steps that are done. */
export function StepDots({ progress }: { progress: ReturnType<typeof onboarding> }) {
  return (
    <span className="flex gap-1" role="img" aria-label={`${progress.done} of ${progress.steps.length} steps done`}>
      {progress.steps.map((s) => (
        <span key={s.key} title={`${s.label}: ${s.done ? "done" : "not yet"}`} className={`h-2 w-5 rounded-full ${s.done ? "bg-sky-700" : "bg-slate-200"}`} />
      ))}
    </span>
  );
}

type Query = { q?: string; filter?: string; page?: number };
const link = (base: string, { q, filter, page }: Query) => {
  const p = new URLSearchParams();
  if (filter) p.set("filter", filter);
  if (q) p.set("q", q);
  if (page && page > 1) p.set("page", String(page));
  const s = p.toString();
  return s ? `${base}?${s}` : base;
};

export function Tabs({ base, filters, current, q, counts }: {
  base: string; filters: readonly (readonly [string, string])[]; current: string; q: string; counts: Record<string, number>;
}) {
  return (
    <nav aria-label="Filter" className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
      {filters.map(([key, label]) => (
        <Link key={key} href={link(base, { q, filter: key })} aria-current={key === current ? "page" : undefined}
          className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${key === current ? "bg-white shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
          {label}<span className="ml-1.5 text-xs text-slate-500">{count(counts[key] ?? 0)}</span>
        </Link>
      ))}
    </nav>
  );
}

export function Search({ base, q, filter, label }: { base: string; q: string; filter?: string; label: string }) {
  return (
    <form action={base} role="search" className="relative w-full sm:ml-auto sm:w-72">
      <SearchIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" width={16} height={16} />
      <input key={q} type="search" name="q" defaultValue={q} aria-label={label} placeholder={label} maxLength={200}
        className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20" />
      {filter && <input type="hidden" name="filter" value={filter} />}
    </form>
  );
}

export function Pager({ base, page, total, shown, q, filter }: { base: string; page: number; total: number; shown: number; q?: string; filter?: string }) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (total === 0 || (pages === 1 && page === 1)) return null;
  const cls = "rounded-lg border border-slate-300 bg-white px-3 py-2 font-medium transition hover:border-sky-600";
  const from = (page - 1) * PAGE_SIZE + 1;
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3 text-sm text-slate-600">
      <span>{shown ? `${count(from)} to ${count(from + shown - 1)} of ${count(total)}` : `Nothing on this page. ${count(total)} in total.`}</span>
      <span className="flex gap-2">
        {page > 1 && <Link href={link(base, { q, filter, page: Math.min(page - 1, pages) })} className={cls}>Previous</Link>}
        {page < pages && <Link href={link(base, { q, filter, page: page + 1 })} className={cls}>Next</Link>}
      </span>
    </nav>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-600">{children}</p>;
}

export const tableBox = "overflow-hidden rounded-xl border border-slate-200 bg-white";
export const th = "px-4 py-2.5 font-medium";
export const td = "px-4 py-3 align-top";
