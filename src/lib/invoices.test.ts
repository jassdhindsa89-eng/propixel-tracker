import { describe, expect, it } from "vitest";
import { InvoiceInput, addDays, agingBucket, invoiceState, nextInvoiceNumber, previewTotals, quarterRange } from "./invoices";

const BC = { gst: 0.05, hst: 0, pst: 0.07, qst: 0 };
describe("previewTotals", () => {
  it("matches the database test (BC, PST only on taxable lines)", () => {
    expect(previewTotals([{ quantity: 1, unitCents: 100000, pst: false }, { quantity: 2, unitCents: 25000, pst: true }], BC))
      .toEqual({ sub: 150000, gst: 7500, hst: 0, pst: 3500, qst: 0, total: 161000 });
  });
  it("HST", () => expect(previewTotals([{ quantity: 2.5, unitCents: 10000, pst: true }], { gst: 0, hst: 0.13, pst: 0, qst: 0 }).total).toBe(28250));
});
describe("helpers", () => {
  it("next number", () => {
    expect(nextInvoiceNumber([])).toBe("INV-1001");
    expect(nextInvoiceNumber(["INV-1001", "INV-1009", "X"])).toBe("INV-1010");
    expect(nextInvoiceNumber(["2026-007"])).toBe("2026-008");
  });
  it("state and aging", () => {
    expect(invoiceState("sent", 0, "2026-01-01", "2026-02-01")).toBe("paid");
    expect(invoiceState("sent", 5, "2026-01-01", "2026-02-01")).toBe("overdue");
    expect(invoiceState("sent", 5, "2026-03-01", "2026-02-01")).toBe("outstanding");
    expect(agingBucket("2026-02-01", "2026-02-01")).toBe(0);
    expect(agingBucket("2026-01-01", "2026-02-01")).toBe(2);
    expect(agingBucket("2025-01-01", "2026-02-01")).toBe(4);
  });
  it("dates", () => {
    expect(addDays("2026-12-15", 30)).toBe("2027-01-14");
    expect(quarterRange("2026", 1)).toEqual(["2026-01-01", "2026-03-31"]);
    expect(quarterRange("2026", 4)).toEqual(["2026-10-01", "2026-12-31"]);
  });
  it("validates an invoice", () => {
    const ok = InvoiceInput.safeParse({ client_id: crypto.randomUUID(), invoice_number: "INV-1", issue_date: "2026-12-01", due_date: "2026-12-31", notes: "",
      lines: [{ description: "Work", quantity: "1.5", unit_price_cents: "$120.00", pst_applies: false }] });
    expect(ok.success && ok.data.lines[0]!.unit_price_cents).toBe(12000);
    expect(InvoiceInput.safeParse({ client_id: crypto.randomUUID(), invoice_number: "1", issue_date: "2026-12-31", due_date: "2026-12-01", notes: "", lines: [] }).success).toBe(false);
  });
});
