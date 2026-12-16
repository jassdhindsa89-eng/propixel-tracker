import { describe, expect, it } from "vitest";
import { ExpenseInput, itcCents, mapCategory, mapHeaders, normalizeDate, safeCell, summarize, type Expense } from "./expenses";

const row = (o: Partial<Expense>): Expense => ({
  id: "x", source: "manual", document_id: null, expense_date: "2026-03-10", vendor: "A", description: "", category: "Office supplies",
  currency: "CAD", subtotal_cents: null, gst_cents: 0, hst_cents: 0, pst_cents: 0, qst_cents: 0, tip_cents: 0, total_cents: 0,
  payment_method: "", notes: "", ...o,
});

describe("itcCents", () => {
  it("claims GST and HST in full", () => expect(itcCents(row({ gst_cents: 500, hst_cents: 0 }))).toBe(500));
  it("halves meals and entertainment", () => expect(itcCents(row({ category: "Meals & entertainment", hst_cents: 301 }))).toBe(151));
  it("ignores foreign currency", () => expect(itcCents(row({ currency: "USD", gst_cents: 500 }))).toBe(0));
});

describe("summarize", () => {
  it("adds up by month, category and vendor", () => {
    const s = summarize([
      row({ expense_date: "2026-01-05", total_cents: 1000, gst_cents: 50, vendor: "Staples" }),
      row({ expense_date: "2026-01-20", total_cents: 2000, category: "Meals & entertainment", gst_cents: 100, vendor: "staples " }),
      row({ expense_date: "2026-03-01", total_cents: 500, currency: "USD" }),
    ]);
    expect(s.all.total).toBe(3000);
    expect(s.all.itc).toBe(100);
    expect(s.months[0]!.total).toBe(3000);
    expect(s.categories[0]!.category).toBe("Meals & entertainment");
    expect(s.vendors).toEqual([{ vendor: "Staples", total: 3000, count: 2 }]);
    expect(s.otherCurrency).toBe(1);
  });
});

describe("import helpers", () => {
  it("maps old categories", () => {
    expect(mapCategory("Hardware & Equipment")).toBe("Equipment (capital)");
    expect(mapCategory("Subcontractors")).toBe("Contractors & subcontractors");
    expect(mapCategory("Training & Certifications")).toBe("Continuing education");
    expect(mapCategory("Bank & Merchant Fees")).toBe("Bank charges & interest");
    expect(mapCategory("Software & subscriptions")).toBe("Software & subscriptions");
    expect(mapCategory("Something odd")).toBe("Other");
  });
  it("finds columns by header", () => {
    expect(mapHeaders(["Date", "Vendor", "Category", "Description", "Subtotal", "GST Paid", "PST Paid", "Total", "Receipt Link"])).toEqual({
      expense_date: "Date", vendor: "Vendor", category: "Category", description: "Description",
      subtotal_cents: "Subtotal", gst_cents: "GST Paid", pst_cents: "PST Paid", total_cents: "Total",
    });
  });
  it("normalizes dates", () => {
    expect(normalizeDate("2026-03-05")).toBe("2026-03-05");
    expect(normalizeDate("3/5/2026")).toBe("2026-03-05");
    expect(normalizeDate("2026/3/5")).toBe("2026-03-05");
  });
  it("validates and converts to cents", () => {
    const e = ExpenseInput.parse({ expense_date: "2026-03-05", vendor: "Best Buy", category: "Office supplies", subtotal_cents: "100", gst_cents: "$5.00", pst_cents: "", total_cents: "1,105.00" });
    expect(e).toMatchObject({ subtotal_cents: 10000, gst_cents: 500, pst_cents: 0, total_cents: 110500, currency: "CAD" });
    expect(ExpenseInput.safeParse({ expense_date: "2026-03-05", vendor: "X", category: "Office supplies", total_cents: "-5" }).success).toBe(false);
  });
  it("defuses formulas", () => {
    expect(safeCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(safeCell("Staples")).toBe("Staples");
  });
});
