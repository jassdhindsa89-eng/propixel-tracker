import { describe, expect, it } from "vitest";
import { todayIn } from "./business";
import { ConfirmedDocument, Extraction, FILE_TOO_LARGE, NewDocument, documentWarnings, formDefaults, sniffMime, toCents, uploadFileError } from "./documents";

const form = (over: Record<string, string> = {}) => ({
  ...formDefaults(null),
  vendor: "Staples",
  document_date: "2026-12-01",
  subtotal_cents: "100.00",
  gst_cents: "5.00",
  pst_cents: "7.00",
  total_cents: "112.00",
  ...over,
});

describe("sniffMime", () => {
  it("recognises real file headers", () => {
    expect(sniffMime(new TextEncoder().encode("%PDF-1.7\n"))).toBe("application/pdf");
    expect(sniffMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(sniffMime(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
  });
  it("rejects anything else", () => {
    expect(sniffMime(new TextEncoder().encode("MZ\x90\0"))).toBeNull();
    expect(sniffMime(new TextEncoder().encode("<html>"))).toBeNull();
    expect(sniffMime(new Uint8Array())).toBeNull();
  });
});

describe("NewDocument", () => {
  const ok = { businessId: "6f1c1f9e-7a7b-4d3a-9a51-6d0f3b0b8a11", fileName: "r.pdf", mimeType: "application/pdf", sizeBytes: 1000 };
  it("accepts a normal upload", () => expect(NewDocument.safeParse(ok).success).toBe(true));
  it("rejects other file types", () => expect(NewDocument.safeParse({ ...ok, mimeType: "text/html" }).success).toBe(false));
  it("limits photos to 5 MB and PDFs to 10 MB", () => {
    expect(NewDocument.safeParse({ ...ok, sizeBytes: 9 * 1024 * 1024 }).success).toBe(true);
    expect(NewDocument.safeParse({ ...ok, mimeType: "image/jpeg", sizeBytes: 6 * 1024 * 1024 }).success).toBe(false);
    expect(NewDocument.safeParse({ ...ok, sizeBytes: 11 * 1024 * 1024 }).success).toBe(false);
    const tooBig = NewDocument.safeParse({ ...ok, mimeType: "image/jpeg", sizeBytes: 6 * 1024 * 1024 });
    expect(tooBig.success).toBe(false);
    if (!tooBig.success) expect(tooBig.error.issues[0]?.message).toBe(FILE_TOO_LARGE);
  });
  it("matches the client check for type and size", () => {
    expect(uploadFileError({ type: "image/jpeg", size: 1000 })).toBeNull();
    expect(uploadFileError({ type: "application/pdf", size: 9 * 1024 * 1024 })).toBeNull();
    expect(uploadFileError({ type: "image/heic", size: 1000 })).toMatch(/HEIC/);
    expect(uploadFileError({ type: "image/jpeg", size: 6 * 1024 * 1024 })).toBe(FILE_TOO_LARGE);
    expect(uploadFileError({ type: "application/pdf", size: 0 })).toBe(FILE_TOO_LARGE);
  });
  it("strips path characters from file names", () => {
    const r = NewDocument.parse({ ...ok, fileName: "../../etc/passwd" });
    expect(r.fileName).not.toContain("/");
  });
});

describe("ConfirmedDocument", () => {
  it("stores money in cents", () => {
    const d = ConfirmedDocument.parse(form({ total_cents: "$1,234.50" }));
    expect(d.total_cents).toBe(123450);
    expect(d.hst_cents).toBeNull();
  });
  it("rejects bad amounts and dates", () => {
    expect(ConfirmedDocument.safeParse(form({ total_cents: "12.345" })).success).toBe(false);
    expect(ConfirmedDocument.safeParse(form({ total_cents: "abc" })).success).toBe(false);
    expect(ConfirmedDocument.safeParse(form({ total_cents: "" })).success).toBe(false);
    expect(ConfirmedDocument.safeParse(form({ document_date: "2026-02-30x" })).success).toBe(false);
  });
});

describe("documentWarnings", () => {
  it("is quiet when everything adds up", () => {
    expect(documentWarnings(ConfirmedDocument.parse(form()), "2026-12-15")).toEqual([]);
  });
  it("flags totals that don't add up, future dates, both GST and HST, and foreign currency", () => {
    const w = documentWarnings(
      ConfirmedDocument.parse(form({ total_cents: "150.00", document_date: "2027-01-01", hst_cents: "13.00", currency: "usd" })),
      "2026-12-15",
    );
    expect(w).toHaveLength(4);
  });
});

describe("formDefaults", () => {
  it("turns the AI reading into form values", () => {
    const x: Extraction = {
      document_kind: "bill", vendor: "Telus", vendor_tax_number: "", customer: "", document_number: "A1",
      customer_address: "", customer_province: "", customer_email: "", customer_phone: "", line_items: [],
      document_date: "2026-11-30", due_date: "not a date", description: "Mobile", currency: "cad",
      subtotal: 80, gst: 4, hst: null, pst: 5.6, qst: null, tip: null, total: 89.6,
      payment_method: "", category: "Phone & internet", confidence: "high", review_notes: "",
    };
    const f = formDefaults(x);
    expect(f.total_cents).toBe("89.60");
    expect(f.due_date).toBe("");
    expect(f.currency).toBe("CAD");
    expect(ConfirmedDocument.parse(f).total_cents).toBe(8960);
  });
});

describe("toCents and todayIn", () => {
  it("rounds dollars to cents", () => {
    expect(toCents(19.999)).toBe(2000);
    expect(toCents(null)).toBeNull();
  });
  it("uses the business's time zone", () => {
    const lateNightPacific = new Date("2026-12-15T05:30:00Z"); // late evening Dec 14 in Vancouver
    expect(todayIn("BC", lateNightPacific)).toBe("2026-12-14");
    expect(todayIn("NS", lateNightPacific)).toBe("2026-12-15");
  });
});
