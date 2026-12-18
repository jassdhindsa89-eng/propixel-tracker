import { describe, expect, it } from "vitest";
import {
  allocateTrips,
  annualKmFromOdometer,
  businessUsePercent,
  effectiveRateLabel,
  formDistanceKm,
  mileageLogbookCsv,
  ratesForProvince,
  ratesForYear,
  resolveDistance,
  summarizeMileage,
  type CalcTrip,
  type LogbookCsvRow,
} from "./cra-mileage";

const trip = (o: Partial<CalcTrip> & Pick<CalcTrip, "id" | "distanceKm">): CalcTrip => ({
  tripDate: "2026-06-01",
  createdAt: "2026-06-01T12:00:00.000Z",
  provinceCode: "BC",
  ...o,
});

const one = (t: CalcTrip, province = "BC") => allocateTrips([t], province)[0]!;

describe("CRA rates 2023–2026", () => {
  const cases: [number, number, number, number, number][] = [
    // year, provincial tier1 cents, tier2, territory tier1, tier2
    [2023, 68, 62, 72, 66],
    [2024, 70, 64, 74, 68],
    [2025, 72, 66, 76, 70],
    [2026, 73, 67, 77, 71],
  ];
  it.each(cases)("%i provincial and territorial rates", (year, t1, t2, tt1, tt2) => {
    const card = ratesForYear(year);
    expect(card.isEstimatedRate).toBe(false);
    expect(card.rateYear).toBe(year);
    expect(card.tier1Cents).toBe(t1);
    expect(card.tier2Cents).toBe(t2);
    expect(card.territoryTier1Cents).toBe(tt1);
    expect(card.territoryTier2Cents).toBe(tt2);
    expect(ratesForProvince(year, "ON").tier1Rate).toBe(t1 / 100);
    expect(ratesForProvince(year, "ON").tier2Rate).toBe(t2 / 100);
    for (const code of ["YT", "NT", "NU", "yt"]) {
      const applied = ratesForProvince(year, code);
      expect(applied.territory).toBe(true);
      expect(applied.tier1Cents).toBe(tt1);
      expect(applied.tier2Cents).toBe(tt2);
      expect(applied.isEstimatedRate).toBe(false);
    }
  });

  it("uses 2026 after 2026 and 2023 before 2023, and flags the estimate", () => {
    const future = ratesForYear(2027);
    expect(future.rateYear).toBe(2026);
    expect(future.tier1Cents).toBe(73);
    expect(future.isEstimatedRate).toBe(true);
    const past = ratesForYear(2022);
    expect(past.rateYear).toBe(2023);
    expect(past.tier1Cents).toBe(68);
    expect(past.isEstimatedRate).toBe(true);
    expect(one(trip({ id: "f", tripDate: "2027-02-01", distanceKm: 10 })).deductibleAmount).toBe(730);
    expect(one(trip({ id: "f", tripDate: "2027-02-01", distanceKm: 10 })).isEstimatedRate).toBe(true);
    expect(one(trip({ id: "p", tripDate: "2022-02-01", distanceKm: 10, provinceCode: "NU" })).deductibleAmount).toBe(720);
    expect(one(trip({ id: "p", tripDate: "2022-02-01", distanceKm: 10, provinceCode: "NU" })).isEstimatedRate).toBe(true);
  });

  it("uses the business province when a trip does not name one", () => {
    const row = one(trip({ id: "d", distanceKm: 10, provinceCode: null }), "YT");
    expect(row.tier1Rate).toBe(0.77);
    expect(row.deductibleAmount).toBe(770);
    expect(one(trip({ id: "o", distanceKm: 10, provinceCode: null }), "ON").tier1Rate).toBe(0.73);
  });
});

describe("5,000 km threshold", () => {
  it("keeps a trip under 5,000 km entirely on tier 1", () => {
    const row = one(trip({ id: "u", distanceKm: 120 }));
    expect(row).toMatchObject({ tier1Km: 120, tier2Km: 0, band: "tier1", cumulativeKmAfter: 120, deductibleAmount: 120 * 73 });
  });

  it("keeps a trip that lands exactly on 5,000 km on tier 1", () => {
    const row = one(trip({ id: "e", distanceKm: 5000 }));
    expect(row).toMatchObject({ tier1Km: 5000, tier2Km: 0, band: "tier1", cumulativeKmAfter: 5000, deductibleAmount: 5000 * 73 });
  });

  it("splits one trip that crosses 5,000 km", () => {
    const [first, second] = allocateTrips([
      trip({ id: "a", tripDate: "2026-06-01", distanceKm: 4950 }),
      trip({ id: "b", tripDate: "2026-06-02", distanceKm: 120 }),
    ], "BC");
    expect(first).toMatchObject({ tier1Km: 4950, tier2Km: 0, cumulativeKmAfter: 4950, deductibleAmount: 4950 * 73 });
    expect(second).toMatchObject({
      tier1Km: 50,
      tier2Km: 70,
      tier1Rate: 0.73,
      tier2Rate: 0.67,
      band: "split",
      cumulativeKmAfter: 5070,
      deductibleAmount: 50 * 73 + 70 * 67,
    });
  });

  it("puts a whole trip on tier 2 once the year is already past 5,000 km", () => {
    const rows = allocateTrips([
      trip({ id: "full", distanceKm: 5100 }),
      trip({ id: "after", tripDate: "2026-07-01", distanceKm: 10 }),
    ], "BC");
    expect(rows[0]).toMatchObject({ tier1Km: 5000, tier2Km: 100, band: "split", deductibleAmount: 5000 * 73 + 100 * 67, cumulativeKmAfter: 5100 });
    expect(rows[1]).toMatchObject({ tier1Km: 0, tier2Km: 10, band: "tier2", tier2Rate: 0.67, deductibleAmount: 670, cumulativeKmAfter: 5110 });
  });

  it("uses the territorial rate on both sides of a split", () => {
    const rows = allocateTrips([
      trip({ id: "a", distanceKm: 4950, provinceCode: "YT" }),
      trip({ id: "b", tripDate: "2026-06-02", distanceKm: 120, provinceCode: "NT" }),
    ], "BC");
    expect(rows[1]).toMatchObject({ tier1Km: 50, tier2Km: 70, tier1Rate: 0.77, tier2Rate: 0.71, deductibleAmount: 50 * 77 + 70 * 71 });
  });

  it("resets the pool on 1 January", () => {
    const rows = allocateTrips([
      trip({ id: "new-year", tripDate: "2026-01-01", createdAt: "2026-01-01T15:00:00.000Z", distanceKm: 2000 }),
      trip({ id: "old-year", tripDate: "2025-12-31", createdAt: "2025-12-31T15:00:00.000Z", distanceKm: 4000 }),
    ], "AB");
    const y2025 = rows.find((r) => r.id === "old-year")!;
    const y2026 = rows.find((r) => r.id === "new-year")!;
    expect(y2025).toMatchObject({ tier1Km: 4000, tier2Km: 0, tier1Rate: 0.72, cumulativeKmAfter: 4000, deductibleAmount: 4000 * 72 });
    expect(y2026).toMatchObject({ tier1Km: 2000, tier2Km: 0, tier1Rate: 0.73, cumulativeKmAfter: 2000, deductibleAmount: 2000 * 73 });
  });

  it("orders a year by date, then created time, then id", () => {
    const rows = allocateTrips([
      trip({ id: "a", tripDate: "2026-01-01", createdAt: "2026-01-02T00:00:00.000Z", distanceKm: 3000 }),
      trip({ id: "z", tripDate: "2026-01-01", createdAt: "2026-01-01T00:00:00.000Z", distanceKm: 3000 }),
      trip({ id: "m", tripDate: "2026-01-01", createdAt: "2026-01-01T00:00:00.000Z", distanceKm: 10 }),
      trip({ id: "b", tripDate: "2026-01-01", createdAt: "2026-01-01T00:00:00.000Z", distanceKm: 10 }),
    ], "BC");
    expect(rows.map((r) => r.id)).toEqual(["b", "m", "z", "a"]);
    expect(rows.find((r) => r.id === "z")).toMatchObject({ tier1Km: 3000, tier2Km: 0, cumulativeKmAfter: 3020 });
    expect(rows.find((r) => r.id === "a")).toMatchObject({ tier1Km: 1980, tier2Km: 1020, band: "split" });
    expect(rows.at(-1)!.cumulativeKmAfter).toBe(6020);
  });

  it("rounds a fractional kilometre to the nearest cent once", () => {
    expect(one(trip({ id: "f", distanceKm: 1.01 })).deductibleAmount).toBe(74);
    expect(one(trip({ id: "h", distanceKm: 0.01 })).deductibleAmount).toBe(1);
  });

  it("summarizes a tax year", () => {
    const rows = allocateTrips([
      trip({ id: "a", distanceKm: 4950 }),
      trip({ id: "b", tripDate: "2026-06-02", distanceKm: 120 }),
    ], "BC");
    expect(summarizeMileage(rows)).toEqual({
      trips: 2,
      totalKm: 5070,
      tier1Km: 5000,
      tier2Km: 70,
      deductibleAmount: 4950 * 73 + 50 * 73 + 70 * 67,
      thresholdKm: 5000,
    });
  });
});

describe("odometer and round trip", () => {
  it("stores a one-way distance as entered", () => {
    expect(resolveDistance({ distanceKm: 12.5, odometerStart: null, odometerEnd: null, isRoundTrip: false })).toEqual({
      ok: true, oneWayKm: 12.5, distanceKm: 12.5, fromOdometer: false, isRoundTrip: false, odometerStart: null, odometerEnd: null,
    });
  });

  it("doubles a one-way distance when the trip is a round trip", () => {
    const r = resolveDistance({ distanceKm: 12.25, odometerStart: null, odometerEnd: null, isRoundTrip: true });
    expect(r).toMatchObject({ ok: true, oneWayKm: 12.25, distanceKm: 24.5, fromOdometer: false });
  });

  it("uses the odometer difference and does not double it", () => {
    const r = resolveDistance({ distanceKm: 999, odometerStart: 100, odometerEnd: 130.5, isRoundTrip: true });
    expect(r).toMatchObject({ ok: true, distanceKm: 30.5, oneWayKm: 15.25, fromOdometer: true, odometerStart: 100, odometerEnd: 130.5 });
  });

  it("rejects a backwards odometer, a single reading, and a missing distance", () => {
    expect(resolveDistance({ distanceKm: null, odometerStart: 10, odometerEnd: 10, isRoundTrip: false }).ok).toBe(false);
    expect(resolveDistance({ distanceKm: null, odometerStart: 12, odometerEnd: 10, isRoundTrip: false })).toMatchObject({ ok: false, field: "odometer_end" });
    expect(resolveDistance({ distanceKm: 5, odometerStart: 10, odometerEnd: null, isRoundTrip: false })).toMatchObject({ ok: false, field: "odometer_end" });
    expect(resolveDistance({ distanceKm: null, odometerStart: null, odometerEnd: null, isRoundTrip: false })).toMatchObject({ ok: false, field: "distance_km" });
    expect(resolveDistance({ distanceKm: 0, odometerStart: null, odometerEnd: null, isRoundTrip: false }).ok).toBe(false);
  });

  it("edits a round trip back to the same stored distance", () => {
    const stored = resolveDistance({ distanceKm: 42, odometerStart: null, odometerEnd: null, isRoundTrip: true });
    expect(stored.ok && stored.distanceKm).toBe(84);
    const again = resolveDistance({
      distanceKm: formDistanceKm(84, true),
      odometerStart: null,
      odometerEnd: null,
      isRoundTrip: true,
    });
    expect(again).toMatchObject({ ok: true, distanceKm: 84, oneWayKm: 42 });
  });

  it("keeps an odometer round trip stable if the odometers are cleared", () => {
    const stored = 30.5;
    const field = formDistanceKm(stored, true);
    expect(resolveDistance({ distanceKm: field, odometerStart: 100, odometerEnd: 130.5, isRoundTrip: true })).toMatchObject({ distanceKm: 30.5 });
    expect(resolveDistance({ distanceKm: field, odometerStart: null, odometerEnd: null, isRoundTrip: true })).toMatchObject({ distanceKm: 30.5 });
  });
});

describe("T2125 business-use percentage", () => {
  it("divides business kilometres by the odometer span", () => {
    const span = annualKmFromOdometer(12000, 27000.5);
    expect(span).toEqual({ totalAnnualKm: 15000.5 });
    if (!("totalAnnualKm" in span)) return;
    expect(businessUsePercent(6000.2, span.totalAnnualKm)).toMatchObject({ percent: 40 });
  });

  it("rejects an empty year and a log that exceeds the odometer", () => {
    expect(annualKmFromOdometer(100, 100)).toHaveProperty("error");
    expect(businessUsePercent(150, 100)).toHaveProperty("error");
    expect(businessUsePercent(10, 0)).toHaveProperty("error");
  });
});

describe("CRA logbook CSV", () => {
  const sample = (): LogbookCsvRow[] => {
    const rows = allocateTrips([
      trip({ id: "a", tripDate: "2026-03-01", distanceKm: 4950 }),
      trip({ id: "b", tripDate: "2026-03-02", distanceKm: 120 }),
    ], "BC");
    return rows.map((r, i) => ({
      tripDate: i === 0 ? "2026-03-01" : "2026-03-02",
      startLocation: i === 0 ? "Shop" : `Say "hello", friend`,
      endLocation: "Client site",
      purpose: i === 0 ? "Client visit" : "On-site support",
      vehicle: "Work truck",
      odometerStart: i === 0 ? 1000 : null,
      odometerEnd: i === 0 ? 5950 : null,
      distanceKm: r.distanceKm,
      cumulativeKmAfter: r.cumulativeKmAfter,
      tier1Km: r.tier1Km,
      tier2Km: r.tier2Km,
      tier1Rate: r.tier1Rate,
      tier2Rate: r.tier2Rate,
      deductibleAmount: r.deductibleAmount,
      notes: i === 0 ? "=HYPERLINK(\"http://evil\")" : "All good",
    }));
  };

  it("escapes quotes, commas and formulas, and adds a totals row", () => {
    const csv = mileageLogbookCsv(sample());
    const lines = csv.trim().split("\r\n");
    expect(lines).toHaveLength(4);
    expect(lines[0]).toContain("Cumulative YTD km");
    expect(lines[1]).toContain("4950.00");
    expect(lines[1]!.startsWith("2026-03-01,Shop,")).toBe(true);
    expect(lines[1]).toContain("'=HYPERLINK");
    expect(lines[2]).toContain(`"Say ""hello"", friend"`);
    expect(lines[2]).toContain("0.73/0.67");
    expect(lines[2]).toContain("83.40");
    expect(lines[3]).toContain("TOTAL");
    expect(lines[3]).toContain("5070.00");
    expect(lines[3]).toContain("5000.00");
    expect(lines[3]).toContain("70.00");
    expect(lines[3]).toContain("3696.90");
    expect(lines[3]).toContain("Not a trip.");
    expect(effectiveRateLabel(0, 10, 0.73, 0.67)).toBe("0.67");
    expect(effectiveRateLabel(10, 0, 0.73, 0.67)).toBe("0.73");
  });

  it("still writes a totals row when there are no trips", () => {
    const csv = mileageLogbookCsv([]);
    expect(csv).toContain("TOTAL");
    expect(csv).toContain("0 trips");
    expect(csv.endsWith("\r\n")).toBe(true);
  });
});
