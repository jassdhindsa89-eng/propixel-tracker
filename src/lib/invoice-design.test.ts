import { describe, expect, it } from "vitest";
import { InvoiceDesign, designFromReading, noteLines, paymentBlocks, rateLabel, termsLabel } from "./invoice-design";

const blank = { legal_name: "", website: "", registration_note: "", tagline: "", brand_color: "", accent_color: "", logo_data_url: "", payment_methods: "", invoice_footer: "", invoice_notes: "" };

describe("InvoiceDesign", () => {
  it("normalises colours and accepts a PNG logo", () => {
    const d = InvoiceDesign.parse({ ...blank, brand_color: "0D2A6E", accent_color: "#04A9F9", logo_data_url: "data:image/png;base64,iVBORw0KGgo=" });
    expect(d.brand_color).toBe("#0d2a6e");
    expect(d.accent_color).toBe("#04a9f9");
  });
  it("rejects bad colours and non-image logos", () => {
    expect(InvoiceDesign.safeParse({ ...blank, brand_color: "navy" }).success).toBe(false);
    expect(InvoiceDesign.safeParse({ ...blank, logo_data_url: "data:image/svg+xml;base64,PHN2Zz4=" }).success).toBe(false);
    expect(InvoiceDesign.safeParse({ ...blank, logo_data_url: "javascript:alert(1)" }).success).toBe(false);
  });
});

describe("designFromReading", () => {
  it("keeps valid values and drops bad colours", () => {
    const d = designFromReading({
      legal_name: "PRO PIXEL IT LTD.", website: "https://propixelit.ca/", registration_note: "BC Inc. No. BC1615656", tagline: "",
      brand_color: "#0D2A6E", accent_color: "bright blue", payment_methods: "Cheque\nPayable to PRO PIXEL IT LTD.",
      thank_you_note: "Thanks!", invoice_notes: "Late payments: 1.5% per month",
    });
    expect(d).toEqual({
      legal_name: "PRO PIXEL IT LTD.", website: "propixelit.ca", registration_note: "BC Inc. No. BC1615656", brand_color: "#0d2a6e",
      payment_methods: "Cheque\nPayable to PRO PIXEL IT LTD.", invoice_footer: "Thanks!", invoice_notes: "Late payments: 1.5% per month",
    });
  });
});

describe("layout helpers", () => {
  it("splits payment methods into blocks", () => {
    expect(paymentBlocks("Interac e-Transfer\nSend to accounts@x.ca\n\n\nCheque\r\nPayable to X")).toEqual([
      { title: "Interac e-Transfer", lines: ["Send to accounts@x.ca"] },
      { title: "Cheque", lines: ["Payable to X"] },
    ]);
  });
  it("bolds short labels but not URLs", () => {
    expect(noteLines("Late payments: 1.5% a month\nBilling questions? Email us\nhttps://x.ca/pay\nJust text")).toEqual([
      { label: "Late payments:", text: "1.5% a month" },
      { label: "Billing questions?", text: "Email us" },
      { label: "", text: "https://x.ca/pay" },
      { label: "", text: "Just text" },
    ]);
  });
  it("labels payment terms and tax rates", () => {
    expect(termsLabel("2026-12-15", "2027-01-14")).toBe("Net 30");
    expect(termsLabel("2026-12-15", "2026-12-15")).toBe("Due on receipt");
    expect(rateLabel(1662, 33238)).toBe("5%");
    expect(rateLabel(1300, 10000)).toBe("13%");
    expect(rateLabel(123, 10000)).toBe("");
  });
});
