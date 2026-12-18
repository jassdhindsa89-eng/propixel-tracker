import { Suspense } from "react";
import Link from "next/link";
import { PROVINCES } from "@/lib/business";
import { allocateTrips, formatKm, formatRate, ratesForProvince, summarizeMileage, TIER_THRESHOLD_KM } from "@/lib/cra-mileage";
import { money } from "@/lib/format";
import { MILEAGE_COLUMNS, normalizeTrip, toCalcTrip } from "@/lib/mileage";
import { loadBusiness } from "@/lib/page-business";
import { pickYear } from "@/lib/year";
import { MileageScreen } from "./mileage-screen";

type Props = PageProps<"/app/b/[businessId]/mileage">;

function provinceName(code: string): string {
  return PROVINCES.find(([c]) => c === code)?.[1] ?? code;
}

async function Mileage({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { businessId } = await params;
  const { supabase, biz, today } = await loadBusiness(businessId, "id, name, province, kind");
  const year = pickYear((await searchParams).year, today.slice(0, 4));
  const [{ data: tripRows }, { data: clientRows }] = await Promise.all([
    supabase.from("mileage_trips").select(MILEAGE_COLUMNS).eq("business_id", businessId)
      .gte("trip_date", `${year}-01-01`).lte("trip_date", `${year}-12-31`)
      .order("trip_date", { ascending: true }).order("created_at", { ascending: true }).order("id", { ascending: true })
      .limit(8000),
    supabase.from("clients").select("id, name").eq("business_id", businessId).order("name"),
  ]);
  const trips = (tripRows ?? []).map((row) => normalizeTrip(row as Record<string, unknown>));
  const allowances = allocateTrips(trips.map(toCalcTrip), biz.province);
  const summary = summarizeMileage(allowances);
  const rates = ratesForProvince(Number(year), biz.province);
  const progress = Math.min(100, (summary.totalKm / TIER_THRESHOLD_KM) * 100);
  const pastTier = Math.max(0, summary.totalKm - TIER_THRESHOLD_KM);
  const base = `/app/b/${businessId}/mileage`;
  const thisYear = +today.slice(0, 4);
  const years = [...new Set([thisYear, thisYear - 1, thisYear - 2, thisYear - 3, Number(year)])].filter((y) => y >= 2000 && y <= 2100).sort((a, b) => b - a).map(String);
  const clients = (clientRows ?? []).map((c) => ({ id: c.id as string, name: c.name as string }));

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 p-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Mileage</h1>
          <p className="max-w-2xl text-slate-600">
            Business driving for {year}. Amounts use the CRA per-kilometre allowance and stay out of Expenses, so a fuel receipt is not counted twice.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <nav aria-label="Tax year" className="flex gap-1 rounded-xl bg-slate-100 p-1">
            {years.map((y) => (
              <Link key={y} href={`${base}?year=${y}`} aria-current={y === year ? "page" : undefined}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${y === year ? "bg-white shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
                {y}
              </Link>
            ))}
          </nav>
          <a href={`${base}/export?year=${year}`} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium transition hover:border-sky-600">
            Export CRA logbook CSV
          </a>
        </div>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-sm text-slate-500">Business kilometres</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{formatKm(summary.totalKm)}</div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={TIER_THRESHOLD_KM} aria-valuenow={Math.min(summary.totalKm, TIER_THRESHOLD_KM)} aria-label="Progress toward the 5,000 km tier 1 threshold">
            <div className="h-full rounded-full bg-sky-700" style={{ width: `${progress}%` }} />
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {pastTier > 0
              ? `5,000 km at the higher rate · ${formatKm(pastTier)} km after that`
              : `${formatKm(summary.totalKm)} of 5,000 km at the higher rate`}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-sm text-slate-500">CRA deductible allowance</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{money(summary.deductibleAmount)}</div>
          <p className="mt-1 text-xs text-slate-500">Per-kilometre allowance for {year}, in CAD.</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-sm text-slate-500">CRA rates · {provinceName(biz.province)}</div>
          <div className="mt-2 space-y-1 text-sm">
            <div className="flex items-baseline justify-between gap-3"><span className="text-slate-600">First 5,000 km</span><span className="font-semibold tabular-nums">{formatRate(rates.tier1Rate)}</span></div>
            <div className="flex items-baseline justify-between gap-3"><span className="text-slate-600">After 5,000 km</span><span className="font-semibold tabular-nums">{formatRate(rates.tier2Rate)}</span></div>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {rates.territory ? "Territorial rate, 4¢ higher than the provinces." : "Provinces. Yukon, Northwest Territories and Nunavut are 4¢ higher."}
            {rates.isEstimatedRate ? ` CRA has not published a ${year} rate, so this uses ${rates.rateYear} and is an estimate.` : ""}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-sm text-slate-500">Trips logged</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{summary.trips}</div>
          <p className="mt-1 text-xs text-slate-500">{summary.trips === 1 ? "One drive in this tax year." : "Drives in this tax year."}</p>
        </div>
      </section>

      <MileageScreen
        businessId={businessId}
        today={today}
        year={year}
        businessProvince={biz.province}
        kind={String(biz.kind ?? "")}
        totalKm={summary.totalKm}
        clients={clients}
        trips={trips}
        allowances={allowances}
      />
    </main>
  );
}

export default function MileagePage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-6xl p-6"><div className="h-8 w-40 animate-pulse rounded bg-slate-200" /></main>}>
      <Mileage params={params} searchParams={searchParams} />
    </Suspense>
  );
}
