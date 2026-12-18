"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { PROVINCES } from "@/lib/business";
import { allocateTrips, formatKm, formatRate, resolveDistance, type CalcTrip } from "@/lib/cra-mileage";
import { money } from "@/lib/format";
import { PURPOSE_CHIPS, distanceInputValue, toCalcTrip, type MileageTrip } from "@/lib/mileage";
import { saveTrip, type TripState } from "./actions";

const input = "w-full rounded-lg border border-slate-300 px-3 py-2 transition focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20";

function readNumber(raw: string): number | null {
  const s = raw.trim().replace(/[$,\s]/g, "");
  if (!s) return null;
  if (!/^\d+(\.\d+)?$/.test(s)) return Number.NaN;
  return Number(s);
}

export function TripForm({
  businessId, today, year, businessProvince, clients, trips, editing, onCancel,
}: {
  businessId: string;
  today: string;
  year: string;
  businessProvince: string;
  clients: { id: string; name: string }[];
  trips: MileageTrip[];
  editing: MileageTrip | null;
  onCancel: () => void;
}) {
  const root = useRef<HTMLFormElement>(null);
  const [date, setDate] = useState(editing?.trip_date ?? (today.startsWith(year) ? today : `${year}-01-01`));
  const [start, setStart] = useState(editing?.start_location ?? "");
  const [end, setEnd] = useState(editing?.end_location ?? "");
  const [purpose, setPurpose] = useState(editing?.purpose ?? "");
  const [distance, setDistance] = useState(editing ? distanceInputValue(editing) : "");
  const [odoStart, setOdoStart] = useState(editing?.odometer_start == null ? "" : editing.odometer_start.toFixed(1));
  const [odoEnd, setOdoEnd] = useState(editing?.odometer_end == null ? "" : editing.odometer_end.toFixed(1));
  const [round, setRound] = useState(editing?.is_round_trip ?? false);
  const [vehicle, setVehicle] = useState(editing?.vehicle_label ?? "");
  const [province, setProvince] = useState(editing?.province_code ?? businessProvince);
  const [clientId, setClientId] = useState(editing?.client_id ?? "");
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const clearForAnother = !editing;
  const [state, action, pending] = useActionState(async (prev: TripState, form: FormData) => {
    const result = await saveTrip(businessId, editing?.id ?? null, prev, form);
    if (result.ok && clearForAnother) {
      setStart(""); setEnd(""); setPurpose(""); setDistance(""); setOdoStart(""); setOdoEnd("");
      setRound(false); setVehicle(""); setClientId(""); setNotes("");
    }
    return result;
  }, {});
  const err = (k: string) => state.fieldErrors?.[k] && <span className="text-xs text-red-700">{state.fieldErrors[k]}</span>;

  useEffect(() => {
    if (editing) root.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [editing]);

  const preview = previewDeduction({ date, distance, odoStart, odoEnd, round, province, trips, editing, year, businessProvince });

  return (
    <form ref={root} id="mileage-form" action={action} className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">{editing ? "Edit trip" : "Add a trip"}</h2>
        {editing && <button type="button" onClick={onCancel} className="text-sm text-slate-500 hover:text-slate-800">Cancel editing</button>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-1 text-sm"><span>Date</span>
          <input name="trip_date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={input} />{err("trip_date")}
        </label>
        <label className="space-y-1 text-sm"><span>Province / territory</span>
          <select name="province_code" value={province} onChange={(e) => setProvince(e.target.value)} className={input}>
            {PROVINCES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm"><span>Start location</span>
          <input name="start_location" required maxLength={200} value={start} onChange={(e) => setStart(e.target.value)} className={input} />{err("start_location")}
        </label>
        <label className="space-y-1 text-sm"><span>Destination</span>
          <input name="end_location" required maxLength={200} value={end} onChange={(e) => setEnd(e.target.value)} className={input} />{err("end_location")}
        </label>
        <div className="space-y-1 text-sm sm:col-span-2 lg:col-span-4">
          <label className="space-y-1"><span>Business purpose</span>
            <input name="purpose" required maxLength={300} value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="Why this drive was for the business" className={input} />
          </label>
          {err("purpose")}
          <div className="flex flex-wrap gap-1.5 pt-1" role="group" aria-label="Common purposes">
            {PURPOSE_CHIPS.map((chip) => (
              <button key={chip} type="button" onClick={() => setPurpose(chip)}
                className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${purpose === chip ? "bg-sky-700 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>
                {chip}
              </button>
            ))}
          </div>
        </div>
        <label className="space-y-1 text-sm"><span>Distance (one-way km)</span>
          <input name="distance_km" inputMode="decimal" value={distance} onChange={(e) => setDistance(e.target.value)} placeholder="0.0" className={input} />{err("distance_km")}
        </label>
        <label className="space-y-1 text-sm"><span>Odometer start</span>
          <input name="odometer_start" inputMode="decimal" value={odoStart} onChange={(e) => setOdoStart(e.target.value)} placeholder="Optional" className={input} />{err("odometer_start")}
        </label>
        <label className="space-y-1 text-sm"><span>Odometer end</span>
          <input name="odometer_end" inputMode="decimal" value={odoEnd} onChange={(e) => setOdoEnd(e.target.value)} placeholder="Optional" className={input} />{err("odometer_end")}
        </label>
        <label className="space-y-1 text-sm"><span>Vehicle</span>
          <input name="vehicle_label" maxLength={80} value={vehicle} onChange={(e) => setVehicle(e.target.value)} placeholder="Work truck" className={input} />
        </label>
        <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 text-sm sm:col-span-2 lg:col-span-4">
          <input name="is_round_trip" type="checkbox" value="true" checked={round} onChange={(e) => setRound(e.target.checked)} className="mt-0.5 size-4 accent-sky-700" />
          <span>
            <span className="font-medium">Round trip</span>
            <span className="mt-0.5 block text-slate-500">
              Tick this when you drove back the same way. A distance you type is one-way, and the log stores both directions.
              An odometer reading already includes the drive back, so it is stored as-is and is not doubled.
            </span>
          </span>
        </label>
        {clients.length > 0 && (
          <label className="space-y-1 text-sm"><span>Client</span>
            <select name="client_id" value={clientId} onChange={(e) => setClientId(e.target.value)} className={input}>
              <option value="">No client</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
        {clients.length === 0 && <input type="hidden" name="client_id" value="" />}
        <label className={`space-y-1 text-sm ${clients.length > 0 ? "sm:col-span-2 lg:col-span-3" : "sm:col-span-2 lg:col-span-4"}`}><span>Notes</span>
          <input name="notes" maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} className={input} />
        </label>
      </div>
      <Preview preview={preview} />
      {state.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
      {state.ok && !pending && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{editing ? "Saved." : "Saved. Add another, or leave the date as it is."}</p>}
      <button disabled={pending} className="rounded-lg bg-sky-700 px-4 py-2.5 font-semibold text-white transition hover:bg-sky-800 disabled:opacity-50">
        {pending ? "Saving…" : editing ? "Save changes" : "Save trip"}
      </button>
    </form>
  );
}

function Preview({ preview }: { preview: ReturnType<typeof previewDeduction> }) {
  if (!preview) return null;
  return (
    <div aria-live="polite" className="rounded-lg bg-slate-50 p-3 text-sm">
      {preview.message && <p className="text-slate-600">{preview.message}</p>}
      {preview.deduction && (
        <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-slate-500">CRA deduction for this trip</div>
            <div className="text-xl font-semibold tabular-nums">{preview.deduction}</div>
            <div className="text-slate-600">{preview.rate}</div>
          </div>
          <div className="text-right text-slate-600">
            <div>Year to date after this trip</div>
            <div className="font-medium tabular-nums">{preview.ytd}</div>
          </div>
        </div>
      )}
      {preview.note && <p className="mt-2 text-amber-800">{preview.note}</p>}
    </div>
  );
}

function previewDeduction(input: {
  date: string; distance: string; odoStart: string; odoEnd: string; round: boolean; province: string;
  trips: MileageTrip[]; editing: MileageTrip | null; year: string; businessProvince: string;
}) {
  const distanceKm = readNumber(input.distance);
  const odometerStart = readNumber(input.odoStart);
  const odometerEnd = readNumber(input.odoEnd);
  const touched = input.distance.trim() !== "" || input.odoStart.trim() !== "" || input.odoEnd.trim() !== "";
  if (!touched || !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return null;
  if ([distanceKm, odometerStart, odometerEnd].some((n) => n !== null && Number.isNaN(n))) {
    return { message: "Enter the distance and odometer as numbers.", deduction: "", rate: "", ytd: "", note: "" };
  }
  const resolved = resolveDistance({
    distanceKm: distanceKm !== null && Number.isNaN(distanceKm) ? null : distanceKm,
    odometerStart: odometerStart !== null && Number.isNaN(odometerStart) ? null : odometerStart,
    odometerEnd: odometerEnd !== null && Number.isNaN(odometerEnd) ? null : odometerEnd,
    isRoundTrip: input.round,
  });
  if (!resolved.ok) return { message: resolved.error, deduction: "", rate: "", ytd: "", note: "" };

  const stored = resolved.fromOdometer
    ? `Odometer difference ${formatKm(resolved.distanceKm)} km is the business distance stored. It is not doubled.`
    : resolved.isRoundTrip
      ? `One-way ${formatKm(resolved.oneWayKm)} km × 2 = ${formatKm(resolved.distanceKm)} km stored.`
      : `${formatKm(resolved.distanceKm)} km stored, one way.`;

  const draftYear = input.date.slice(0, 4);
  const outside = draftYear !== input.year;
  const pool: CalcTrip[] = input.trips
    .filter((t) => t.trip_date.startsWith(draftYear) && t.id !== input.editing?.id)
    .map(toCalcTrip);
  const allowance = allocateTrips([
    ...pool,
    {
      id: "draft",
      tripDate: input.date,
      createdAt: input.editing?.created_at ?? "9999-12-31T00:00:00.000Z",
      distanceKm: resolved.distanceKm,
      provinceCode: input.province,
    },
  ], input.businessProvince).find((a) => a.id === "draft");
  if (!allowance) return { message: stored, deduction: "", rate: "", ytd: "", note: "" };
  const rate = allowance.band === "split"
    ? `${formatKm(allowance.tier1Km)} km at ${formatRate(allowance.tier1Rate)} and ${formatKm(allowance.tier2Km)} km at ${formatRate(allowance.tier2Rate)}`
    : allowance.band === "tier2"
      ? `${formatKm(allowance.tier2Km)} km at ${formatRate(allowance.tier2Rate)}`
      : `${formatKm(allowance.tier1Km)} km at ${formatRate(allowance.tier1Rate)}`;
  return {
    message: stored,
    deduction: money(allowance.deductibleAmount),
    rate,
    ytd: `${formatKm(allowance.cumulativeKmAfter)} km`,
    note: [
      allowance.isEstimatedRate ? `CRA has not published a ${draftYear} rate. This uses the ${allowance.rateYear} rate.` : "",
      outside ? `This date is outside ${input.year}, so other trips that year are not in this preview.` : "",
    ].filter(Boolean).join(" "),
  };
}
