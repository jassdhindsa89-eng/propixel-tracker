import { describe, expect, it } from "vitest";
import { LATEST_RATE_YEAR, ratesForYear } from "./cra-mileage";
import { clampKm, ESTIMATE_MAX_KM, estimateAllowance } from "./mileage-estimate";

describe("estimateAllowance", () => {
  const card = ratesForYear(LATEST_RATE_YEAR);

  it("keeps the first 5,000 km on the higher rate", () => {
    const e = estimateAllowance(1000, false);
    expect(e).toMatchObject({ rateYear: LATEST_RATE_YEAR, km: 1000, tier1Km: 1000, tier2Km: 0 });
    expect(e.totalCents).toBe(1000 * card.tier1Cents);
  });

  it("splits a year that goes past 5,000 km", () => {
    const e = estimateAllowance(8000, false);
    expect(e.tier1Km).toBe(5000);
    expect(e.tier2Km).toBe(3000);
    expect(e.totalCents).toBe(5000 * card.tier1Cents + 3000 * card.tier2Cents);
  });

  it("uses the territory rates when asked", () => {
    const e = estimateAllowance(100, true);
    expect(e.tier1Cents).toBe(card.territoryTier1Cents);
    expect(e.totalCents).toBe(100 * card.territoryTier1Cents);
  });

  it("treats blanks, negatives and huge numbers safely", () => {
    expect(clampKm(Number.NaN)).toBe(0);
    expect(clampKm(-5)).toBe(0);
    expect(clampKm(10 ** 9)).toBe(ESTIMATE_MAX_KM);
    expect(estimateAllowance(-20, false).totalCents).toBe(0);
    expect(estimateAllowance(10 ** 9, false).km).toBe(ESTIMATE_MAX_KM);
  });
});
