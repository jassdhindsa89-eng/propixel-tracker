"use client";
import { useId, useState } from "react";
import { formatKm, formatRate } from "@/lib/cra-mileage";
import { money } from "@/lib/format";
import { clampKm, ESTIMATE_MAX_KM, estimateAllowance } from "@/lib/mileage-estimate";

/** The slider covers common years; the box takes anything up to the estimate limit. */
const SLIDER_MAX = 20000;
export const EXAMPLE_KM = 8000;

/**
 * A worked example of the CRA per-km split the mileage logbook uses. It only
 * does arithmetic in the browser: nothing is saved or sent anywhere.
 */
export function MileageEstimator({ initialKm = EXAMPLE_KM }: { initialKm?: number }) {
  const [text, setText] = useState(String(initialKm));
  const [territory, setTerritory] = useState(false);
  const id = useId();
  const km = clampKm(Number(text || 0));
  const e = estimateAllowance(km, territory);
  const tier1Share = e.km > 0 ? Math.min(100, (e.thresholdKm / Math.max(e.km, e.thresholdKm)) * 100) : 0;
  const filled = Math.min(100, (e.km / Math.max(e.km, e.thresholdKm)) * 100);

  return (
    <form className="space-y-5" onSubmit={(ev) => ev.preventDefault()}>
      <div>
        <label htmlFor={`${id}-km`} className="block text-sm font-medium text-slate-800">
          Business kilometres in {e.rateYear}
        </label>
        <div className="mt-2 flex items-center gap-3">
          <input
            id={`${id}-km`}
            type="number"
            inputMode="decimal"
            min={0}
            max={ESTIMATE_MAX_KM}
            aria-describedby={`${id}-note`}
            step="any"
            value={text}
            onChange={(ev) => setText(ev.target.value)}
            className="min-h-11 w-32 rounded-lg border border-slate-300 bg-white px-3 text-base tabular-nums focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600"
          />
          <span className="text-sm text-slate-600">km</span>
        </div>
        <input
          type="range"
          aria-label="Business kilometres"
          aria-valuetext={`${formatKm(Math.min(km, SLIDER_MAX))} km`}
          min={0}
          max={SLIDER_MAX}
          step={100}
          value={Math.min(km, SLIDER_MAX)}
          onChange={(ev) => setText(ev.target.value)}
          className="mt-3 h-11 w-full cursor-pointer accent-sky-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700"
        />
      </div>

      <fieldset>
        <legend className="text-sm font-medium text-slate-800">Where the driving is</legend>
        <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
          {[
            { value: false, label: "A province" },
            { value: true, label: "Yukon, NWT or Nunavut" },
          ].map((o) => (
            <label key={o.label} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-700">
              <input
                type="radio"
                name={`${id}-where`}
                checked={territory === o.value}
                onChange={() => setTerritory(o.value)}
                className="size-4 accent-sky-700"
              />
              {o.label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
        <p className="text-sm text-slate-600">Example allowance</p>
        <output htmlFor={`${id}-km`} aria-live="polite" className="mt-1 block text-3xl font-semibold tabular-nums text-slate-900">
          {money(e.totalCents)}
        </output>
        <div className="relative mt-4 h-3 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
          <div
            className="absolute inset-y-0 left-0 bg-sky-700 motion-safe:transition-[width] motion-safe:duration-300"
            style={{ width: `${Math.min(filled, tier1Share)}%` }}
          />
          <div
            className="absolute inset-y-0 bg-sky-300 motion-safe:transition-[left,width] motion-safe:duration-300"
            style={{ left: `${tier1Share}%`, width: `${Math.max(0, filled - tier1Share)}%` }}
          />
        </div>
        <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="flex items-center gap-2 text-slate-600">
              <span className="size-2.5 rounded-full bg-sky-700" aria-hidden="true" />
              First {formatKm(e.thresholdKm)} km
            </dt>
            <dd className="tabular-nums text-slate-900">
              {formatKm(e.tier1Km)} km × {formatRate(e.tier1Cents / 100)}
            </dd>
          </div>
          <div>
            <dt className="flex items-center gap-2 text-slate-600">
              <span className="size-2.5 rounded-full bg-sky-300" aria-hidden="true" />
              After that
            </dt>
            <dd className="tabular-nums text-slate-900">
              {formatKm(e.tier2Km)} km × {formatRate(e.tier2Cents / 100)}
            </dd>
          </div>
        </dl>
      </div>
      <p id={`${id}-note`} className="text-xs text-slate-600">
        Example only, using CRA&rsquo;s {e.rateYear} per-km rates. It is not tax advice, and nothing you type here is saved or sent.
      </p>
    </form>
  );
}
