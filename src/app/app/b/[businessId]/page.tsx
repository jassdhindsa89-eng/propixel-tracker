import { Suspense } from "react";
import Link from "next/link";
import { z } from "zod";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { todayIn } from "@/lib/business";
import type { ConfirmedDocument } from "@/lib/documents";
import { allocateTrips, formatKm, summarizeMileage } from "@/lib/cra-mileage";
import { money } from "@/lib/format";
import { AlertIcon, CarIcon, ChartIcon, UploadIcon } from "@/components/icons";

type Params = PageProps<"/app/b/[businessId]">["params"];

function Tile({ label, value, hint, href, tone = "default" }: { label: string; value: string; hint?: string; href?: string; tone?: "default" | "warn" }) {
  const inner = (
    <>
      <div className="text-sm text-slate-500">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${tone === "warn" ? "text-amber-700" : ""}`}>{value}</div>
      {hint && <div className="mt-1 text-xs text-slate-500">{hint}</div>}
    </>
  );
  const cls = "block rounded-xl border border-slate-200 bg-white p-4 animate-[fade-up_200ms_ease-out]";
  return href ? <Link href={href} className={`${cls} transition hover:-translate-y-0.5 hover:border-sky-600 hover:shadow-sm`}>{inner}</Link> : <div className={cls}>{inner}</div>;
}

async function Overview({ params }: { params: Params }) {
  const { businessId } = await params;
  if (!z.uuid().safeParse(businessId).success) notFound();
  const { supabase } = await requireUser();
  const { data: business } = await supabase.from("businesses").select("id, name, province").eq("id", businessId).single();
  if (!business) notFound();

  const today = todayIn(business.province);
  const month = today.slice(0, 7);
  const year = today.slice(0, 4);
  const { data: docs } = await supabase
    .from("documents")
    .select("id, status, confirmed, extracted, file_name, created_at")
    .eq("business_id", businessId)
    .order("created_at", { ascending: false })
    .limit(1000);

  const saved = (docs ?? []).filter((d) => d.status === "confirmed" && d.confirmed).map((d) => d.confirmed as ConfirmedDocument);
  // Only CAD purchases are added up; other currencies need conversion first (step 3).
  const cad = saved.filter((c) => c.currency === "CAD" && c.document_kind !== "sales_invoice");
  const sum = (list: ConfirmedDocument[], f: (c: ConfirmedDocument) => number | null) => list.reduce((s, c) => s + (f(c) ?? 0), 0);
  const thisMonth = cad.filter((c) => c.document_date.startsWith(month));
  const thisYear = cad.filter((c) => c.document_date.startsWith(year));
  const review = (docs ?? []).filter((d) => d.status === "needs_review").length;
  const [{ data: sent }, { data: bal }, { data: mileRows }] = await Promise.all([
    supabase.from("invoices").select("id, due_date").eq("business_id", businessId).eq("status", "sent"),
    supabase.from("invoice_balances").select("invoice_id, balance_cents").eq("business_id", businessId),
    supabase.from("mileage_trips").select("id, trip_date, distance_km, province_code, created_at")
      .eq("business_id", businessId).gte("trip_date", `${year}-01-01`).lte("trip_date", `${year}-12-31`).limit(8000),
  ]);
  const balance = new Map((bal ?? []).map((b) => [b.invoice_id, b.balance_cents as number]));
  const open = (sent ?? []).filter((i) => (balance.get(i.id) ?? 0) > 0);
  const owed = open.reduce((a, i) => a + (balance.get(i.id) ?? 0), 0);
  const overdue = open.filter((i) => i.due_date < today).length;
  const mileage = summarizeMileage(allocateTrips((mileRows ?? []).map((row) => ({
    id: String(row.id),
    tripDate: String(row.trip_date).slice(0, 10),
    createdAt: String(row.created_at),
    distanceKm: Number(row.distance_km),
    provinceCode: row.province_code == null ? null : String(row.province_code),
  })), business.province));
  const base = `/app/b/${businessId}`;
  const monthName = new Date(`${month}-15T12:00:00Z`).toLocaleString("en-CA", { month: "long", timeZone: "UTC" });

  return (
    <main className="mx-auto w-full max-w-5xl space-y-8 p-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Overview</h1>
          <p className="text-slate-600">{business.name} · {year}</p>
        </div>
        <Link href={`${base}/documents`} className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 font-semibold text-white shadow-sm transition hover:bg-sky-800">
          <UploadIcon /> Add a receipt
        </Link>
      </header>

      {review > 0 && (
        <Link href={`${base}/documents?status=needs_review`} className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900 transition hover:border-amber-400">
          <AlertIcon className="text-amber-600" />
          <span className="flex-1">{review === 1 ? "1 document is" : `${review} documents are`} waiting for you to check.</span>
          <span className="font-medium">Review →</span>
        </Link>
      )}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label={`Spent in ${monthName}`} value={money(sum(thisMonth, (c) => c.total_cents))} hint={`${thisMonth.length} receipts`} href={`${base}/documents?status=confirmed`} />
        <Tile label={`Spent in ${year}`} value={money(sum(thisYear, (c) => c.total_cents))} hint={`${thisYear.length} receipts`} href={`${base}/documents?status=confirmed`} />
        <Tile label="Owed to you" value={money(owed)} hint={overdue ? `${overdue} overdue` : `${open.length} unpaid invoices`} tone={overdue ? "warn" : "default"} href={`${base}/invoices?filter=unpaid`} />
        <Tile label="Waiting for review" value={String(review)} tone={review ? "warn" : "default"} href={`${base}/documents?status=needs_review`} />
      </section>

      <section className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <h2 className="font-semibold">Recent documents</h2>
            <Link href={`${base}/documents`} className="text-sm text-sky-700 hover:underline">See all</Link>
          </div>
          <ul className="divide-y divide-slate-100">
            {(docs ?? []).slice(0, 6).map((d) => {
              const c = d.confirmed as ConfirmedDocument | null;
              const x = d.extracted as { vendor?: string | null } | null;
              const linkable = d.status === "confirmed" || d.status === "needs_review";
              const row = (
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <span className="min-w-0 truncate">{c?.vendor || x?.vendor || d.file_name}</span>
                  <span className="shrink-0 tabular-nums text-slate-600">{c ? money(c.total_cents, c.currency) : d.status === "needs_review" ? "To review" : ""}</span>
                </div>
              );
              return <li key={d.id}>{linkable ? <Link href={`${base}/documents/${d.id}`} className="block transition hover:bg-slate-50">{row}</Link> : row}</li>;
            })}
            {docs?.length === 0 && (
              <li className="p-6 text-center text-slate-600">
                Nothing here yet. <Link href={`${base}/documents`} className="text-sky-700 hover:underline">Add your first receipt</Link>.
              </li>
            )}
          </ul>
        </div>
        <div className="space-y-3">
          <Link href={`${base}/reports`} className="flex gap-3 rounded-xl border border-slate-200 bg-white p-4 transition hover:-translate-y-0.5 hover:border-sky-600 hover:shadow-sm">
            <ChartIcon className="mt-0.5 shrink-0 text-sky-700" />
            <div>
              <div className="font-medium">Reports</div>
              <div className="text-sm text-slate-600">Charts, category summary, GST credits, Excel download.</div>
            </div>
          </Link>
          <Link href={`${base}/mileage`} className="flex gap-3 rounded-xl border border-slate-200 bg-white p-4 transition hover:-translate-y-0.5 hover:border-sky-600 hover:shadow-sm">
            <CarIcon className="mt-0.5 shrink-0 text-sky-700" />
            <div>
              <div className="font-medium">Mileage</div>
              <div className="text-sm text-slate-600">
                {mileage.trips
                  ? `${formatKm(mileage.totalKm)} km · ${money(mileage.deductibleAmount)} CRA allowance`
                  : "CRA logbook and the per-kilometre allowance."}
              </div>
            </div>
          </Link>
        </div>
      </section>
    </main>
  );
}

export default function OverviewPage({ params }: PageProps<"/app/b/[businessId]">) {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-5xl p-6"><div className="h-8 w-40 animate-pulse rounded bg-slate-200" /></main>}>
      <Overview params={params} />
    </Suspense>
  );
}
