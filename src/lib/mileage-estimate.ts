import { allocateTrips, LATEST_RATE_YEAR, ratesForProvince, TIER_THRESHOLD_KM } from "./cra-mileage";

/** Highest figure the public estimator accepts. Matches the per-trip limit in the logbook. */
export const ESTIMATE_MAX_KM = 100000;

export type MileageEstimate = {
  rateYear: number;
  km: number;
  tier1Km: number;
  tier2Km: number;
  tier1Cents: number;
  tier2Cents: number;
  /** Integer CAD cents. */
  totalCents: number;
  thresholdKm: number;
};

/** Turn whatever is in the box into kilometres the estimate can use. */
export function clampKm(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.min(value, ESTIMATE_MAX_KM);
}

/**
 * The landing page estimate: one year's business kilometres at CRA's per-km
 * rates. It runs through the same split as the logbook, so the two agree.
 */
export function estimateAllowance(km: number, territory: boolean, year = LATEST_RATE_YEAR): MileageEstimate {
  const province = territory ? "YT" : null;
  const rates = ratesForProvince(year, province);
  const [row] = allocateTrips(
    [{ id: "estimate", tripDate: `${year}-01-01`, createdAt: "", distanceKm: clampKm(km), provinceCode: province }],
    "",
  );
  return {
    rateYear: rates.rateYear,
    km: row!.distanceKm,
    tier1Km: row!.tier1Km,
    tier2Km: row!.tier2Km,
    tier1Cents: rates.tier1Cents,
    tier2Cents: rates.tier2Cents,
    totalCents: row!.deductibleAmount,
    thresholdKm: TIER_THRESHOLD_KM,
  };
}
