import { describe, expect, it } from "vitest";
import { invoiceFromExtraction, matchClient, normalizeName } from "./invoice-import";
import { previewTotals } from "./invoices";

// What the reader returns for a real invoice (INV-2026-001, GST only, $349.00).
const reading = {
  document_kind: "sales_invoice" as const,
  customer: "Ivash Dental Inc.",
  customer_address: "Surrey, BC",
  customer_province: "BC",
  customer_email: "",
  customer_phone: "778-929-0291",
  document_number: "INV-2026-001",
  document_date: "2026-12-04",
  due_date: "2027-01-03",
  subtotal: 332.38, gst: 16.62, hst: null, pst: null, qst: null, total: 349,
  line_items: [
    { description: "Canon imageCLASS multifunction laser printer Supplied new in box", quantity: 1, unit_price: 275.94, amount: 275.94 },
    { description: "BC electronics recycling fee (Return-It)", quantity: 1, unit_price: 6.95, amount: 6.95 },
    { description: "2-year device protection plan", quantity: null, unit_price: null, amount: 49.49 },
  ],
};
const opts = { today: "2026-12-15", termsDays: 30, suggestedNumber: "INV-1001" };
const BC = { gst: 0.05, hst: 0, pst: 0.07, qst: 0 };

describe("invoiceFromExtraction", () => {
  it("rebuilds the sample invoice and adds the client", () => {
    const r = invoiceFromExtraction(reading, [], opts);
    expect(r.invoice_number).toBe("INV-2026-001");
    expect([r.issue_date, r.due_date]).toEqual(["2026-12-04", "2027-01-03"]);
    expect(r.lines.map((l) => [l.quantity, l.unit_price, l.pst_applies])).toEqual([["1", "275.94", false], ["1", "6.95", false], ["1", "49.49", false]]);
    expect(r.new_client).toEqual({ name: "Ivash Dental Inc.", email: "", address: "Surrey, BC", province: "BC", notes: "Phone: 778-929-0291" });
    expect(r.client_id).toBe("");
    const t = previewTotals(r.lines.map((l) => ({ quantity: +l.quantity, unitCents: Math.round(+l.unit_price * 100), pst: l.pst_applies })), BC);
    expect(t.total).toBe(r.printed.total);
    expect(r.printed).toEqual({ subtotal: 33238, tax: 1662, total: 34900 });
  });
  it("uses an existing client with the same name", () => {
    const r = invoiceFromExtraction(reading, [{ id: "c1", name: "IVASH DENTAL" }, { id: "c2", name: "Other" }], opts);
    expect(r.client_id).toBe("c1");
    expect(r.new_client).toBeNull();
  });
  it("copes with an empty or old reading", () => {
    const r = invoiceFromExtraction({ subtotal: 100, description: "Support", document_date: "bad" }, [], opts);
    expect(r.lines).toEqual([{ description: "Support", quantity: "1", unit_price: "100.00", pst_applies: false }]);
    expect(r.invoice_number).toBe("INV-1001");
    expect(r.issue_date).toBe("2026-12-15");
    expect(r.due_date).toBe("2027-01-14");
    expect(invoiceFromExtraction(null, [], opts).new_client?.name).toBe("");
  });
  it("ticks PST when the PDF charged it and drops bad emails and provinces", () => {
    const r = invoiceFromExtraction({ ...reading, pst: 23.27, customer_email: "nope", customer_province: "XX" }, [], opts);
    expect(r.lines.every((l) => l.pst_applies)).toBe(true);
    expect(r.new_client?.email).toBe("");
    expect(r.new_client?.province).toBe("");
  });
});

describe("matchClient", () => {
  it("ignores case, punctuation and company suffixes", () => {
    expect(normalizeName("Smith & Co. Dental, Ltd.")).toBe("smith and dental");
    expect(matchClient("ivash dental inc", [{ id: "a", name: "Ivash Dental Inc." }])?.id).toBe("a");
    expect(matchClient("Ivash", [{ id: "a", name: "Ivash Dental Inc." }])).toBeNull();
    expect(matchClient("Same", [{ id: "a", name: "Same" }, { id: "b", name: "SAME" }])).toBeNull();
  });
});
