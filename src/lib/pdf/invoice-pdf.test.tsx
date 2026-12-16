import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { writeFileSync } from "node:fs";
import { invoicePdf } from "./invoice-pdf";
import type { InvoiceDoc } from "../invoice-doc";

export const SAMPLE: InvoiceDoc = {
  business: { name: "PRO PIXEL IT LTD.", address: "20529 74B Avenue, Langley, BC V2Y 3S8", email: "accounts@propixelit.ca", phone: "604-217-4006",
    gst_number: "741076574RT0001", pst_number: "", qst_number: "", invoice_footer: "Pay by Interac e-Transfer to accounts@propixelit.ca. Late payments accrue 1.5% per month." },
  client: { name: "Ivash Dental Inc.", email: "office@example.com", address: "Surrey, BC" },
  invoice: { id: "x", number: "INV-2026-001", issue_date: "2026-12-04", due_date: "2027-01-03", status: "sent", province: "BC", provinceName: "British Columbia",
    notes: "", subtotal: 33238, gst: 1662, hst: 0, pst: 0, qst: 0, total: 34900, paid: 0, balance: 34900 },
  lines: [
    { description: "Canon imageCLASS multifunction laser printer. Supplied new in box", quantity: 1, unit: 27594, amount: 27594, pstExempt: false },
    { description: "BC electronics recycling fee (Return-It)", quantity: 1, unit: 695, amount: 695, pstExempt: false },
    { description: "2-year device protection plan", quantity: 1, unit: 4949, amount: 4949, pstExempt: false },
  ],
};

describe("invoicePdf", () => {
  it("renders a PDF", async () => {
    const pdf = await invoicePdf(SAMPLE);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    if (process.env.WRITE_SAMPLE_PDF) writeFileSync(process.env.WRITE_SAMPLE_PDF, pdf);
  });
});
