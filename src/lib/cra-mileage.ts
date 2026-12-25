/**
 * CRA automobile allowance (prescribed per-kilometre rates).
 *
 * The higher rate applies to the first 5,000 business kilometres in a
 * calendar year, then the lower rate. The 5,000 km pool resets on 1 January
 * and is shared by every trip of one business in that tax year. Territories
 * (YT, NT, NU) are 4 cents higher. A trip that crosses 5,000 km is split.
 *
 * `deductibleAmount` is an integer number of CAD cents.
 */

export const TIER_THRESHOLD_KM = 5000;
export const TERRITORIES = ["YT", "NT", "NU"] as const;

/** Cents per kilometre for the provinces. Territories add 4 cents. */
const KNOWN_CENTS: Record<number, { tier1: number; tier2: number }> = {
  2023: { tier1: 68, tier2: 62 },
  2024: { tier1: 70, tier2: 64 },
  2025: { tier1: 72, tier2: 66 },
  2026: { tier1: 73, tier2: 67 },
};
const FIRST_YEAR = 2023;
/** Newest year with a published rate in this file. */
export const LATEST_RATE_YEAR = 2026;
const LATEST_YEAR = LATEST_RATE_YEAR;
const TERRITORY_EXTRA_CENTS = 4;
const THRESHOLD_HUNDREDTHS = TIER_THRESHOLD_KM * 100;

export type RateCard = {
  /** Calendar year the caller asked about. */
  year: number;
  /** Year whose published rate is actually used. */
  rateYear: number;
  tier1Cents: number;
  tier2Cents: number;
  territoryTier1Cents: number;
  territoryTier2Cents: number;
  /** Dollars per km, for display. */
  tier1Rate: number;
  tier2Rate: number;
  territoryTier1Rate: number;
  territoryTier2Rate: number;
  isEstimatedRate: boolean;
};

export type AppliedRates = {
  tier1Rate: number;
  tier2Rate: number;
  tier1Cents: number;
  tier2Cents: number;
  isEstimatedRate: boolean;
  rateYear: number;
  territory: boolean;
};

export type CalcTrip = {
  id: string;
  /** YYYY-MM-DD. The calendar year of this date owns the 5,000 km pool. */
  tripDate: string;
  createdAt: string;
  distanceKm: number;
  /** Null uses the business province. */
  provinceCode: string | null;
};

export type TripBand = "tier1" | "tier2" | "split";

export type TripAllowance = {
  id: string;
  distanceKm: number;
  tier1Km: number;
  tier2Km: number;
  tier1Rate: number;
  tier2Rate: number;
  /** Integer CAD cents. */
  deductibleAmount: number;
  cumulativeKmAfter: number;
  isEstimatedRate: boolean;
  rateYear: number;
  band: TripBand;
};

export type MileageSummary = {
  trips: number;
  totalKm: number;
  tier1Km: number;
  tier2Km: number;
  deductibleAmount: number;
  thresholdKm: number;
};

const dollars = (cents: number) => cents / 100;

export function isTerritory(province: string | null | undefined): boolean {
  return (TERRITORIES as readonly string[]).includes((province ?? "").trim().toUpperCase());
}

/** Published rate for a calendar year. Years outside 2023–2026 use the nearest known year and are estimates. */
export function ratesForYear(year: number): RateCard {
  const rateYear = year > LATEST_YEAR ? LATEST_YEAR : year < FIRST_YEAR ? FIRST_YEAR : year;
  const known = KNOWN_CENTS[rateYear] ?? KNOWN_CENTS[LATEST_YEAR]!;
  const territoryTier1Cents = known.tier1 + TERRITORY_EXTRA_CENTS;
  const territoryTier2Cents = known.tier2 + TERRITORY_EXTRA_CENTS;
  return {
    year,
    rateYear,
    tier1Cents: known.tier1,
    tier2Cents: known.tier2,
    territoryTier1Cents,
    territoryTier2Cents,
    tier1Rate: dollars(known.tier1),
    tier2Rate: dollars(known.tier2),
    territoryTier1Rate: dollars(territoryTier1Cents),
    territoryTier2Rate: dollars(territoryTier2Cents),
    isEstimatedRate: rateYear !== year,
  };
}

/** Rate that applies to one trip: the business province, unless the trip names its own. */
export function ratesForProvince(year: number, province: string | null | undefined, fallbackProvince = ""): AppliedRates {
  const card = ratesForYear(year);
  const territory = isTerritory(province || fallbackProvince);
  const tier1Cents = territory ? card.territoryTier1Cents : card.tier1Cents;
  const tier2Cents = territory ? card.territoryTier2Cents : card.tier2Cents;
  return {
    tier1Rate: dollars(tier1Cents),
    tier2Rate: dollars(tier2Cents),
    tier1Cents,
    tier2Cents,
    isEstimatedRate: card.isEstimatedRate,
    rateYear: card.rateYear,
    territory,
  };
}

function compareTrips(a: CalcTrip, b: CalcTrip): number {
  if (a.tripDate !== b.tripDate) return a.tripDate < b.tripDate ? -1 : 1;
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}

const hundredths = (km: number) => Math.round(km * 100);
const fromHundredths = (h: number) => h / 100;

/**
 * Split every trip across the year's 5,000 km threshold.
 * Order is trip date, then created time, then id. Each calendar year has its own pool.
 */
export function allocateTrips(trips: CalcTrip[], fallbackProvince: string): TripAllowance[] {
  const ytd = new Map<number, number>();
  const out: TripAllowance[] = [];
  for (const trip of [...trips].sort(compareTrips)) {
    const year = Number(trip.tripDate.slice(0, 4));
    const before = ytd.get(year) ?? 0;
    const dist = Math.max(0, hundredths(trip.distanceKm));
    const room = Math.max(0, THRESHOLD_HUNDREDTHS - before);
    const tier1H = Math.min(dist, room);
    const tier2H = dist - tier1H;
    const rates = ratesForProvince(year, trip.provinceCode, fallbackProvince);
    const deductibleAmount = Math.round((tier1H * rates.tier1Cents + tier2H * rates.tier2Cents) / 100);
    const after = before + dist;
    ytd.set(year, after);
    const band: TripBand = tier1H > 0 && tier2H > 0 ? "split" : tier2H > 0 ? "tier2" : "tier1";
    out.push({
      id: trip.id,
      distanceKm: fromHundredths(dist),
      tier1Km: fromHundredths(tier1H),
      tier2Km: fromHundredths(tier2H),
      tier1Rate: rates.tier1Rate,
      tier2Rate: rates.tier2Rate,
      deductibleAmount,
      cumulativeKmAfter: fromHundredths(after),
      isEstimatedRate: rates.isEstimatedRate,
      rateYear: rates.rateYear,
      band,
    });
  }
  return out;
}

const sumHundredths = (values: number[]) => values.reduce((total, n) => total + hundredths(n), 0) / 100;

export function summarizeMileage(rows: TripAllowance[]): MileageSummary {
  return {
    trips: rows.length,
    totalKm: sumHundredths(rows.map((r) => r.distanceKm)),
    tier1Km: sumHundredths(rows.map((r) => r.tier1Km)),
    tier2Km: sumHundredths(rows.map((r) => r.tier2Km)),
    deductibleAmount: rows.reduce((total, r) => total + r.deductibleAmount, 0),
    thresholdKm: TIER_THRESHOLD_KM,
  };
}

export type DistanceField = "distance_km" | "odometer_start" | "odometer_end";

export type ResolvedDistance = {
  ok: true;
  /** Figure the form is showing as the one-way distance. */
  oneWayKm: number;
  /** Business kilometres stored on the trip. Odometer readings are not doubled. */
  distanceKm: number;
  fromOdometer: boolean;
  isRoundTrip: boolean;
  odometerStart: number | null;
  odometerEnd: number | null;
};

export type DistanceFailure = { ok: false; field: DistanceField; error: string };

const roundTo = (n: number, places: number) => {
  const factor = 10 ** places;
  return Math.round(n * factor) / factor;
};

/**
 * Turn the form into the kilometres stored.
 * Both odometer boxes win: distance = end − start, and a round trip is not doubled.
 * Otherwise the distance box is one-way, and a round trip stores twice that.
 */
export function resolveDistance(input: {
  distanceKm: number | null;
  odometerStart: number | null;
  odometerEnd: number | null;
  isRoundTrip: boolean;
}): ResolvedDistance | DistanceFailure {
  const start = input.odometerStart;
  const end = input.odometerEnd;
  const hasStart = start !== null;
  const hasEnd = end !== null;
  if (hasStart !== hasEnd) {
    return {
      ok: false,
      field: hasStart ? "odometer_end" : "odometer_start",
      error: "Enter both odometer readings, or leave both blank and type the distance.",
    };
  }
  if (hasStart && hasEnd && start !== null && end !== null) {
    if (start < 0 || end < 0) return { ok: false, field: "odometer_start", error: "Odometer readings can't be negative." };
    if (end <= start) return { ok: false, field: "odometer_end", error: "The ending odometer has to be higher than the start." };
    const distanceKm = roundTo(end - start, 2);
    if (distanceKm <= 0 || distanceKm > 100000) {
      return { ok: false, field: "odometer_end", error: "That odometer difference isn't a usable trip distance." };
    }
    return {
      ok: true,
      oneWayKm: input.isRoundTrip ? roundTo(distanceKm / 2, 2) : distanceKm,
      distanceKm,
      fromOdometer: true,
      isRoundTrip: input.isRoundTrip,
      odometerStart: roundTo(start, 1),
      odometerEnd: roundTo(end, 1),
    };
  }
  if (input.distanceKm === null) return { ok: false, field: "distance_km", error: "Enter the distance, or both odometer readings." };
  if (!(input.distanceKm > 0)) return { ok: false, field: "distance_km", error: "Distance has to be more than 0." };
  const oneWayKm = roundTo(input.distanceKm, 2);
  const distanceKm = input.isRoundTrip ? roundTo(oneWayKm * 2, 2) : oneWayKm;
  if (distanceKm <= 0 || distanceKm > 100000) return { ok: false, field: "distance_km", error: "That distance is too long for one trip." };
  return { ok: true, oneWayKm, distanceKm, fromOdometer: false, isRoundTrip: input.isRoundTrip, odometerStart: null, odometerEnd: null };
}

/**
 * Value to put back in the distance box when editing.
 * The box is one-way whenever the trip is a round trip, so saving again does not double it.
 */
export function formDistanceKm(storedKm: number, isRoundTrip: boolean): number {
  return isRoundTrip ? roundTo(storedKm / 2, 2) : roundTo(storedKm, 2);
}

export function annualKmFromOdometer(start: number, end: number): { totalAnnualKm: number } | { error: string } {
  if (!(end > start)) return { error: "The year-end odometer has to be higher than the year-start reading." };
  const totalAnnualKm = roundTo(end - start, 1);
  if (totalAnnualKm <= 0 || totalAnnualKm > 1_000_000) return { error: "That odometer span isn't a usable year." };
  return { totalAnnualKm };
}

/** Business km ÷ total km driven, for the T2125 business-use percentage. */
export function businessUsePercent(businessKm: number, totalAnnualKm: number): { businessKm: number; totalAnnualKm: number; percent: number } | { error: string } {
  if (!(totalAnnualKm > 0)) return { error: "Enter the total kilometres driven this year." };
  if (businessKm < 0) return { error: "Business kilometres can't be negative." };
  if (businessKm - totalAnnualKm > 0.009) {
    return { error: "Business kilometres in the log are higher than the total driven. Check the odometer or the trips." };
  }
  const percent = Math.round((businessKm / totalAnnualKm) * 10000) / 100;
  return { businessKm: roundTo(businessKm, 2), totalAnnualKm: roundTo(totalAnnualKm, 2), percent };
}

export function effectiveRateLabel(tier1Km: number, tier2Km: number, tier1Rate: number, tier2Rate: number): string {
  const rate = (n: number) => n.toFixed(2);
  if (tier1Km > 0 && tier2Km > 0) return `${rate(tier1Rate)}/${rate(tier2Rate)}`;
  if (tier2Km > 0) return rate(tier2Rate);
  return rate(tier1Rate);
}

export type LogbookCsvRow = {
  tripDate: string;
  startLocation: string;
  endLocation: string;
  purpose: string;
  vehicle: string;
  odometerStart: number | null;
  odometerEnd: number | null;
  distanceKm: number;
  cumulativeKmAfter: number;
  tier1Km: number;
  tier2Km: number;
  tier1Rate: number;
  tier2Rate: number;
  deductibleAmount: number;
  notes: string;
};

export const MILEAGE_CSV_HEADERS = [
  "Date",
  "Start Location",
  "End Location",
  "Purpose",
  "Vehicle",
  "Odometer Start",
  "Odometer End",
  "Distance km",
  "Cumulative YTD km",
  "Tier 1 km",
  "Tier 2 km",
  "Effective Rate",
  "CRA Deduction CAD",
  "Notes",
] as const;

/** Prefix a spreadsheet formula so Excel and Sheets treat it as text. */
function csvSafe(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function csvField(value: string): string {
  const safe = csvSafe(value);
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

const km2 = (n: number) => n.toFixed(2);
const money2 = (cents: number) => (cents / 100).toFixed(2);

/** CRA logbook CSV, including a totals row. Caller passes trips already in log order. */
export function mileageLogbookCsv(rows: LogbookCsvRow[]): string {
  const lines = [MILEAGE_CSV_HEADERS.map((h) => csvField(h)).join(",")];
  for (const row of rows) {
    lines.push(
      [
        row.tripDate,
        row.startLocation,
        row.endLocation,
        row.purpose,
        row.vehicle,
        row.odometerStart === null ? "" : row.odometerStart.toFixed(1),
        row.odometerEnd === null ? "" : row.odometerEnd.toFixed(1),
        km2(row.distanceKm),
        km2(row.cumulativeKmAfter),
        km2(row.tier1Km),
        km2(row.tier2Km),
        effectiveRateLabel(row.tier1Km, row.tier2Km, row.tier1Rate, row.tier2Rate),
        money2(row.deductibleAmount),
        row.notes,
      ].map(csvField).join(","),
    );
  }
  const distance = sumHundredths(rows.map((r) => r.distanceKm));
  const tier1 = sumHundredths(rows.map((r) => r.tier1Km));
  const tier2 = sumHundredths(rows.map((r) => r.tier2Km));
  const cents = rows.reduce((total, r) => total + r.deductibleAmount, 0);
  lines.push(
    [
      "TOTAL",
      "",
      "",
      `${rows.length} trips`,
      "",
      "",
      "",
      km2(distance),
      "",
      km2(tier1),
      km2(tier2),
      "",
      money2(cents),
      "Totals for this tax year. Not a trip.",
    ].map(csvField).join(","),
  );
  return lines.join("\r\n") + "\r\n";
}

export function formatKm(km: number): string {
  return new Intl.NumberFormat("en-CA", { maximumFractionDigits: 2 }).format(km);
}

export function formatRate(dollarsPerKm: number): string {
  return `$${dollarsPerKm.toFixed(2)}/km`;
}
