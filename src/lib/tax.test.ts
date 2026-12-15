import { describe, expect, it } from "vitest";
import { receiptWarnings, splitTotal, taxOn, type TaxRate } from "./tax";

const BC: TaxRate = { gst: 0.05, hst: 0, pst: 0.07, qst: 0 };
const ON: TaxRate = { gst: 0, hst: 0.13, pst: 0, qst: 0 };
const QC: TaxRate = { gst: 0.05, hst: 0, pst: 0, qst: 0.09975 };
const NS: TaxRate = { gst: 0, hst: 0.14, pst: 0, qst: 0 };

describe("taxOn", () => {
  it("BC: GST 5% + PST 7%", () => {
    expect(taxOn(10000, BC)).toEqual({ gst: 500, hst: 0, pst: 700, qst: 0, total: 11200 });
  });
  it("BC with PST exempt item", () => {
    expect(taxOn(10000, BC, { pstApplies: false }).total).toBe(10500);
  });
  it("Ontario: HST 13% only", () => {
    expect(taxOn(10000, ON)).toEqual({ gst: 0, hst: 1300, pst: 0, qst: 0, total: 11300 });
  });
  it("Quebec: GST + QST 9.975%", () => {
    expect(taxOn(10000, QC)).toMatchObject({ gst: 500, qst: 998, total: 11498 });
  });
  it("Nova Scotia: HST 14%", () => {
    expect(taxOn(10000, NS).total).toBe(11400);
  });
});

describe("splitTotal", () => {
  it("parts always add back to the total", () => {
    for (const total of [1, 99, 1120, 11200, 12345, 99999]) {
      for (const rate of [BC, ON, QC, NS]) {
        const s = splitTotal(total, rate);
        expect(s.subtotal + s.gst + s.hst + s.pst + s.qst).toBe(total);
      }
    }
  });
  it("BC $112.00 total splits to $100 + $5 + $7", () => {
    expect(splitTotal(11200, BC)).toMatchObject({ subtotal: 10000, gst: 500, pst: 700 });
  });
});

describe("receiptWarnings", () => {
  it("clean BC receipt has no warnings", () => {
    expect(receiptWarnings({ subtotal: 10000, gst: 500, pst: 700, total: 11200 }, BC)).toEqual([]);
  });
  it("flags wrong GST and a total that doesn't add up", () => {
    const w = receiptWarnings({ subtotal: 10000, gst: 900, pst: 700, total: 12000 }, BC);
    expect(w).toHaveLength(2);
  });
});
