"use client";
import { useEffect, useRef, useState } from "react";
import { annualKmFromOdometer, businessUsePercent, formatKm } from "@/lib/cra-mileage";

const input = "w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20";

function readNumber(raw: string): number | null {
  const s = raw.trim().replace(/[$,\s]/g, "");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : Number.NaN;
}

/** Optional T2125 helper. Does not change the per-kilometre allowance. */
export function BusinessUse({ businessKm, kind }: { businessKm: number; kind: string }) {
  const details = useRef<HTMLDetailsElement>(null);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [total, setTotal] = useState("");
  useEffect(() => {
    if (kind === "sole_proprietor" && details.current) details.current.open = true;
  }, [kind]);

  const startN = readNumber(start);
  const endN = readNumber(end);
  const totalN = readNumber(total);
  let error = "";
  let percent: number | null = null;
  let annual: number | null = null;
  const odometersReady = startN !== null && endN !== null;
  if (odometersReady && (Number.isNaN(startN) || Number.isNaN(endN))) error = "Enter the odometer readings as numbers.";
  else if (odometersReady) {
    const span = annualKmFromOdometer(startN, endN);
    if ("error" in span) error = span.error;
    else {
      annual = span.totalAnnualKm;
      const use = businessUsePercent(businessKm, span.totalAnnualKm);
      if ("error" in use) error = use.error;
      else percent = use.percent;
    }
  } else if (totalN !== null) {
    if (Number.isNaN(totalN)) error = "Enter the total kilometres as a number.";
    else {
      annual = totalN;
      const use = businessUsePercent(businessKm, totalN);
      if ("error" in use) error = use.error;
      else percent = use.percent;
    }
  }

  return (
    <details ref={details} className="rounded-xl border border-slate-200 bg-white">
      <summary className="cursor-pointer list-none px-4 py-3 font-semibold">
        T2125 business-use percentage
        <span className="ml-2 text-sm font-normal text-slate-500">Optional. For actual vehicle expenses.</span>
      </summary>
      <div className="space-y-4 border-t border-slate-100 p-4">
        <p className="text-sm text-slate-600">
          There are two ways to claim vehicle costs, and a business uses one of them.
          A corporation, or any employer, can pay an employee a per-kilometre allowance.
          CRA treats an allowance at or below the rates on this page as reasonable, and the totals above are that allowance.
          A sole proprietor on Form T2125 instead deducts the business portion of real vehicle costs
          (fuel, insurance, repairs, depreciation). That portion is business kilometres divided by all kilometres driven in the year.
          The per-kilometre rates are not the T2125 deduction. This is a record for you and your accountant, not a filing.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="space-y-1 text-sm"><span>Year-start odometer</span>
            <input value={start} onChange={(e) => setStart(e.target.value)} inputMode="decimal" className={input} />
          </label>
          <label className="space-y-1 text-sm"><span>Year-end odometer</span>
            <input value={end} onChange={(e) => setEnd(e.target.value)} inputMode="decimal" className={input} />
          </label>
          <label className="space-y-1 text-sm"><span>Or total km driven</span>
            <input value={total} onChange={(e) => setTotal(e.target.value)} inputMode="decimal" placeholder="If you don't have the odometer" className={input} />
          </label>
        </div>
        <div className="rounded-lg bg-slate-50 p-3 text-sm">
          <div className="text-slate-500">Business kilometres in this log</div>
          <div className="text-lg font-semibold tabular-nums">{formatKm(businessKm)} km</div>
          {percent !== null && annual !== null && (
            <div className="mt-2">
              <div className="text-slate-500">Business use ({formatKm(businessKm)} ÷ {formatKm(annual)})</div>
              <div className="text-2xl font-semibold tabular-nums text-sky-800">{percent.toFixed(2)}%</div>
            </div>
          )}
          {error && <p className="mt-2 text-red-700">{error}</p>}
          {!error && percent === null && <p className="mt-2 text-slate-500">Enter the year-start and year-end odometer, or the total kilometres driven.</p>}
        </div>
      </div>
    </details>
  );
}
