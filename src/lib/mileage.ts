import { z } from "zod";
import { PROVINCES } from "./business";
import { formDistanceKm, resolveDistance, type CalcTrip } from "./cra-mileage";
import { isoDate } from "./documents";

const provinceCodes = PROVINCES.map(([c]) => c) as [string, ...string[]];

/**
 * public.mileage_trips, as stored.
 * `distance_km` is the business kilometres claimed. A round trip entered as
 * a one-way distance is already doubled. Odometer trips store end − start.
 * The CRA allowance is not stored; it is calculated from the rates for the trip date.
 */
export type MileageTripRecord = {
  id: string;
  business_id: string;
  user_id: string;
  trip_date: string;
  start_location: string;
  end_location: string;
  purpose: string;
  distance_km: number;
  is_round_trip: boolean;
  odometer_start: number | null;
  odometer_end: number | null;
  vehicle_label: string | null;
  province_code: string | null;
  client_id: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

/** Columns the mileage screens read. user_id is stamped by the database. */
export type MileageTrip = {
  id: string;
  trip_date: string;
  start_location: string;
  end_location: string;
  purpose: string;
  distance_km: number;
  is_round_trip: boolean;
  odometer_start: number | null;
  odometer_end: number | null;
  vehicle_label: string | null;
  province_code: string | null;
  client_id: string | null;
  notes: string | null;
  created_at: string;
};

export const MILEAGE_COLUMNS =
  "id, trip_date, start_location, end_location, purpose, distance_km, is_round_trip, odometer_start, odometer_end, vehicle_label, province_code, client_id, notes, created_at";

export const PURPOSE_CHIPS = ["Client visit", "On-site support", "Supplies / errand", "Bank / accountant"] as const;

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

export function normalizeTrip(row: Record<string, unknown>): MileageTrip {
  return {
    id: String(row.id),
    trip_date: String(row.trip_date).slice(0, 10),
    start_location: String(row.start_location ?? ""),
    end_location: String(row.end_location ?? ""),
    purpose: String(row.purpose ?? ""),
    distance_km: num(row.distance_km) ?? 0,
    is_round_trip: row.is_round_trip === true,
    odometer_start: num(row.odometer_start),
    odometer_end: num(row.odometer_end),
    vehicle_label: row.vehicle_label == null || row.vehicle_label === "" ? null : String(row.vehicle_label),
    province_code: row.province_code == null || row.province_code === "" ? null : String(row.province_code),
    client_id: row.client_id == null || row.client_id === "" ? null : String(row.client_id),
    notes: row.notes == null || row.notes === "" ? null : String(row.notes),
    created_at: String(row.created_at),
  };
}

export function toCalcTrip(t: MileageTrip): CalcTrip {
  return {
    id: t.id,
    tripDate: t.trip_date,
    createdAt: t.created_at,
    distanceKm: t.distance_km,
    provinceCode: t.province_code,
  };
}

/** What the distance box shows so a second save does not double a round trip. */
export function distanceInputValue(t: Pick<MileageTrip, "distance_km" | "is_round_trip">): string {
  const n = formDistanceKm(t.distance_km, t.is_round_trip);
  return String(n);
}

const MileageFields = z.object({
  trip_date: isoDate,
  start_location: z.string().trim().min(1, "Enter where you started.").max(200),
  end_location: z.string().trim().min(1, "Enter the destination.").max(200),
  purpose: z.string().trim().min(1, "Enter the business purpose. CRA asks for one on every trip.").max(300),
  distance_km: z.string().trim().max(20),
  is_round_trip: z.string().trim().max(10),
  odometer_start: z.string().trim().max(20),
  odometer_end: z.string().trim().max(20),
  vehicle_label: z.string().trim().max(80),
  province_code: z.enum(provinceCodes),
  client_id: z.string().trim().max(40),
  notes: z.string().trim().max(1000),
});

export type MileageWrite = {
  trip_date: string;
  start_location: string;
  end_location: string;
  purpose: string;
  distance_km: number;
  is_round_trip: boolean;
  odometer_start: number | null;
  odometer_end: number | null;
  vehicle_label: string | null;
  province_code: string;
  client_id: string | null;
  notes: string | null;
};

export const MILEAGE_FIELDS = [
  "trip_date", "start_location", "end_location", "purpose", "distance_km", "is_round_trip",
  "odometer_start", "odometer_end", "vehicle_label", "province_code", "client_id", "notes",
] as const;

function readNumber(raw: string): number | null {
  const s = raw.trim().replace(/[$,\s]/g, "");
  if (!s) return null;
  if (!/^\d+(\.\d+)?$/.test(s)) return Number.NaN;
  return Number(s);
}

/** Validate a trip form. Distance is stored as the business kilometres claimed. */
export function parseMileage(raw: unknown): { ok: true; data: MileageWrite } | { ok: false; fieldErrors: Record<string, string> } {
  const parsed = MileageFields.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0] ?? "")] ??= issue.message;
    return { ok: false, fieldErrors };
  }
  const v = parsed.data;
  const fieldErrors: Record<string, string> = {};
  const distance = readNumber(v.distance_km);
  const odoStart = readNumber(v.odometer_start);
  const odoEnd = readNumber(v.odometer_end);
  if (distance !== null && Number.isNaN(distance)) fieldErrors.distance_km = "Enter kilometres as a number.";
  if (odoStart !== null && Number.isNaN(odoStart)) fieldErrors.odometer_start = "Enter the odometer as a number.";
  if (odoEnd !== null && Number.isNaN(odoEnd)) fieldErrors.odometer_end = "Enter the odometer as a number.";
  if (v.client_id && !z.uuid().safeParse(v.client_id).success) fieldErrors.client_id = "Choose a client.";
  if (Object.keys(fieldErrors).length) return { ok: false, fieldErrors };

  const resolved = resolveDistance({
    distanceKm: distance,
    odometerStart: odoStart,
    odometerEnd: odoEnd,
    isRoundTrip: v.is_round_trip === "true" || v.is_round_trip === "on" || v.is_round_trip === "1",
  });
  if (!resolved.ok) return { ok: false, fieldErrors: { [resolved.field]: resolved.error } };
  return {
    ok: true,
    data: {
      trip_date: v.trip_date,
      start_location: v.start_location,
      end_location: v.end_location,
      purpose: v.purpose,
      distance_km: resolved.distanceKm,
      is_round_trip: resolved.isRoundTrip,
      odometer_start: resolved.odometerStart,
      odometer_end: resolved.odometerEnd,
      vehicle_label: v.vehicle_label || null,
      province_code: v.province_code,
      client_id: v.client_id || null,
      notes: v.notes || null,
    },
  };
}
