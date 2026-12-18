import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { readFileSync, writeFileSync } from "node:fs";
import { invoicePdf } from "./invoice-pdf";
import type { InvoiceDoc } from "../invoice-doc";

export const SAMPLE: InvoiceDoc = {
  business: {
    name: "Pro Pixel IT", address: "20529 74B Avenue, Langley, BC V2Y 3S8", email: "info@propixelit.ca", phone: "604-217-4006",
    gst_number: "74107 6574 RT0001", pst_number: "", qst_number: "",
    invoice_footer: "Managed services cover the period shown and renew monthly. Project work is billed on completion of each milestone.",
    legal_name: "PRO PIXEL IT LTD.", website: "propixelit.ca", registration_note: "BC Inc. No. BC1615656",
    tagline: "Pro Pixel IT · Website · Infrastructure · Security · A/V · Help Desk", brand_color: "#0d2a6e", accent_color: "#04a9f9",
    logo_data_url: process.env.SAMPLE_LOGO ? `data:image/jpeg;base64,${readFileSync(process.env.SAMPLE_LOGO).toString("base64")}` : "",
    payment_methods: "Interac e-Transfer\nSend to accounts@propixelit.ca. Put the invoice number in the message.\n\nBank / wire transfer (EFT)\nBank ___  Inst. ___  Transit ___  Acct ___\n\nCheque\nPayable to PRO PIXEL IT LTD., mailed to the address above.",
    invoice_notes: "Late payments: balances unpaid after the due date accrue interest at 1.5% per month (18% per year).\nBilling questions? Email accounts@propixelit.ca or call 604-217-4006.\nTechnical support: support@propixelit.ca",
  },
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
  it("renders without any design set", async () => {
    const plain = { ...SAMPLE, business: { ...SAMPLE.business, logo_data_url: "", brand_color: "", accent_color: "", payment_methods: "", invoice_notes: "", invoice_footer: "", tagline: "" } };
    expect((await invoicePdf(plain)).subarray(0, 5).toString()).toBe("%PDF-");
  });
  it("renders a PDF", async () => {
    const pdf = await invoicePdf(SAMPLE);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.includes(Buffer.from("LedgerRoll"))).toBe(true);
    expect(pdf.includes(Buffer.from("Pro Pixel Tracker"))).toBe(false);
    if (process.env.WRITE_SAMPLE_PDF) writeFileSync(process.env.WRITE_SAMPLE_PDF, pdf);
  });
});
