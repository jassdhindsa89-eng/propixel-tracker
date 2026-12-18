"use client";
import { useMemo, useState } from "react";
import { SearchIcon } from "@/components/icons";
import { formatKm, formatRate, type TripAllowance } from "@/lib/cra-mileage";
import { money } from "@/lib/format";
import type { MileageTrip } from "@/lib/mileage";
import { deleteTrip } from "./actions";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function Band({ row }: { row: TripAllowance }) {
  const label = row.band === "split" ? "Split" : row.band === "tier2" ? "Tier 2" : "Tier 1";
  const cls = row.band === "split" ? "bg-amber-50 text-amber-900" : row.band === "tier2" ? "bg-slate-100 text-slate-700" : "bg-sky-50 text-sky-800";
  const detail = row.band === "split"
    ? `${formatKm(row.tier1Km)} km at ${formatRate(row.tier1Rate)}, then ${formatKm(row.tier2Km)} km at ${formatRate(row.tier2Rate)}`
    : formatRate(row.band === "tier2" ? row.tier2Rate : row.tier1Rate);
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>{label}</span>
      <span className="text-xs text-slate-500">{detail}</span>
    </span>
  );
}

export function Logbook({
  businessId, year, trips, allowances, clientNames, editingId, onEdit,
}: {
  businessId: string;
  year: string;
  trips: MileageTrip[];
  allowances: TripAllowance[];
  clientNames: Record<string, string>;
  editingId: string | null;
  onEdit: (trip: MileageTrip) => void;
}) {
  const [q, setQ] = useState("");
  const [month, setMonth] = useState("");
  const [band, setBand] = useState("");
  const byId = useMemo(() => new Map(allowances.map((a) => [a.id, a])), [allowances]);
  const ordered = useMemo(() => allowances.map((a) => trips.find((t) => t.id === a.id)).filter((t): t is MileageTrip => !!t), [allowances, trips]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return ordered.filter((t) => {
      const a = byId.get(t.id);
      if (!a) return false;
      if (month && t.trip_date.slice(5, 7) !== month) return false;
      if (band && a.band !== band) return false;
      if (!s) return true;
      const client = t.client_id ? clientNames[t.client_id] ?? "" : "";
      return `${t.start_location} ${t.end_location} ${t.purpose} ${t.vehicle_label ?? ""} ${t.notes ?? ""} ${client}`.toLowerCase().includes(s);
    });
  }, [ordered, byId, q, month, band, clientNames]);

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
          <option value="">All {year}</option>
          {MONTHS.map((m, i) => <option key={m} value={String(i + 1).padStart(2, "0")}>{m}</option>)}
        </select>
        <select value={band} onChange={(e) => setBand(e.target.value)} aria-label="Rate applied" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
          <option value="">All rates</option>
          <option value="tier1">Tier 1</option>
          <option value="split">Split</option>
          <option value="tier2">Tier 2</option>
        </select>
        <label className="relative ml-auto w-full sm:w-72">
          <span className="sr-only">Search trips</span>
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" width={16} height={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search route, purpose, vehicle"
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20" />
        </label>
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="bg-slate-50 text-left text-slate-600">
            <tr>
              <th className="px-3 py-2 font-medium">Date</th>
              <th className="px-3 py-2 font-medium">Route</th>
              <th className="px-3 py-2 font-medium">Purpose</th>
              <th className="px-3 py-2 text-right font-medium">Distance</th>
              <th className="px-3 py-2 font-medium">Rate applied</th>
              <th className="px-3 py-2 text-right font-medium">CRA deduction</th>
              <th className="px-3 py-2"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shown.map((t) => {
              const a = byId.get(t.id)!;
              const client = t.client_id ? clientNames[t.client_id] : "";
              return (
                <tr key={t.id} className={editingId === t.id ? "bg-sky-50" : "hover:bg-slate-50"}>
                  <td className="whitespace-nowrap px-3 py-2 tabular-nums">{t.trip_date}</td>
                  <td className="max-w-56 px-3 py-2">
                    <div className="truncate">{t.start_location} → {t.end_location}</div>
                    {t.vehicle_label && <div className="truncate text-xs text-slate-500">{t.vehicle_label}</div>}
                  </td>
                  <td className="max-w-48 px-3 py-2">
                    <div className="truncate">{t.purpose}</div>
                    {client && <div className="truncate text-xs text-slate-500">{client}</div>}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                    {formatKm(t.distance_km)} km
                    {t.is_round_trip && <div className="text-xs text-slate-500">Round trip</div>}
                  </td>
                  <td className="px-3 py-2"><Band row={a} /></td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-medium tabular-nums">{money(a.deductibleAmount)}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    <button type="button" onClick={() => onEdit(t)} className="rounded px-2 py-1 text-sky-700 hover:bg-sky-50">Edit</button>
                    <form className="inline" action={deleteTrip.bind(null, businessId, t.id)}
                      onSubmit={(e) => { if (!window.confirm(`Delete the ${t.trip_date} trip to ${t.end_location}?`)) e.preventDefault(); }}>
                      <button className="rounded px-2 py-1 text-red-700 hover:bg-red-50">Delete</button>
                    </form>
                  </td>
                </tr>
              );
            })}
            {shown.length === 0 && (
              <tr><td colSpan={7} className="p-8 text-center text-slate-500">{trips.length ? "Nothing matches." : `No trips in ${year} yet.`}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
