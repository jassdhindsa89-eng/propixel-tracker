import { z } from "zod";

/** File types the reader accepts. The AI can read all of these directly. */
export const DOCUMENT_TYPES = {
  "application/pdf": { label: "PDF", maxBytes: 10 * 1024 * 1024 },
  "image/jpeg": { label: "JPEG", maxBytes: 5 * 1024 * 1024 },
  "image/png": { label: "PNG", maxBytes: 5 * 1024 * 1024 },
  "image/webp": { label: "WebP", maxBytes: 5 * 1024 * 1024 },
} as const;
export type DocumentMime = keyof typeof DOCUMENT_TYPES;
export const DOCUMENT_MIMES = Object.keys(DOCUMENT_TYPES) as [DocumentMime, ...DocumentMime[]];

/** Shown on the file picker. HEIC is converted to JPEG in the browser before upload. */
export const DOCUMENT_FILE_ACCEPT = [...DOCUMENT_MIMES, "image/heic", "image/heif"].join(",");

export const FILE_TOO_LARGE = "That file is too large. PDFs can be up to 10 MB and photos up to 5 MB.";
export const FILE_TYPE_ERROR =
  'Upload a PDF or a photo (JPEG, PNG or WebP). iPhone HEIC photos: set the camera to "Most Compatible" or share as JPEG.';

/** Client-side check mirroring NewDocument, before a file is sent. */
export function uploadFileError(file: { type: string; size: number }): string | null {
  if (!(file.type in DOCUMENT_TYPES)) return FILE_TYPE_ERROR;
  const max = DOCUMENT_TYPES[file.type as DocumentMime].maxBytes;
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > max) return FILE_TOO_LARGE;
  return null;
}

/** AI reads allowed per business per day, to keep costs predictable. */
export const DAILY_AI_READS = 100;

/**
 * Expense categories that fit most professional practices. They follow the
 * CRA business-expense lines (T2125 / T2 GIFI) closely enough for an
 * accountant to map them. Step 3 makes these editable per business.
 */
export const CATEGORIES = [
  "Advertising & marketing",
  "Meals & entertainment",
  "Insurance",
  "Bank charges & interest",
  "Office supplies",
  "Professional supplies",
  "Software & subscriptions",
  "Equipment (capital)",
  "Professional fees",
  "Rent",
  "Repairs & maintenance",
  "Phone & internet",
  "Utilities",
  "Travel",
  "Vehicle & fuel",
  "Memberships, licences & dues",
  "Continuing education",
  "Contractors & subcontractors",
  "Other",
] as const;

export const DOCUMENT_KINDS = [
  ["receipt", "Receipt"],
  ["bill", "Bill / supplier invoice"],
  ["sales_invoice", "Invoice I issued"],
  ["other", "Other"],
] as const;

/** What the AI returns. Amounts are dollars as printed; null when not shown. */
export const Extraction = z.object({
  document_kind: z.enum(["receipt", "bill", "sales_invoice", "other"]),
  vendor: z.string().describe("Trading name of the business that issued the document"),
  vendor_tax_number: z.string().describe("GST/HST registration number if printed, else empty string"),
  customer: z.string().describe("Who the document is addressed to, if shown, else empty string"),
  customer_address: z.string().describe("The customer's street address, city, province and postal code as printed, on one line, else empty string"),
  customer_province: z.string().describe("Two-letter Canadian province or territory code of the customer's address (e.g. BC), else empty string"),
  customer_email: z.string().describe("The customer's email if printed, else empty string"),
  customer_phone: z.string().describe("The customer's phone number if printed, else empty string"),
  document_number: z.string().describe("Receipt or invoice number, else empty string"),
  document_date: z.string().describe("YYYY-MM-DD, or empty string if not visible"),
  due_date: z.string().describe("YYYY-MM-DD for bills and invoices with a due date, else empty string"),
  description: z.string().describe("Short summary of what was bought or billed, at most about 120 characters"),
  currency: z.string().describe("ISO currency code, e.g. CAD or USD"),
  subtotal: z.number().nullable(),
  gst: z.number().nullable(),
  hst: z.number().nullable(),
  pst: z.number().nullable(),
  qst: z.number().nullable(),
  tip: z.number().nullable(),
  total: z.number().nullable().describe("Final amount including taxes, tips and fees"),
  payment_method: z.string().describe("Card type and last 4 digits, cash, etc., else empty string"),
  line_items: z
    .array(
      z.object({
        description: z.string().describe("The item or service, with any detail line printed under it"),
        quantity: z.number().nullable().describe("Quantity or hours; null if not shown"),
        unit_price: z.number().nullable().describe("Price per unit or hourly rate before tax; null if not shown"),
        amount: z.number().nullable().describe("Line amount before tax; null if not shown"),
      }),
    )
    .describe("Each billed line of an invoice the practice issued, in order. Empty array for receipts and bills."),
  category: z.enum(CATEGORIES),
  confidence: z.enum(["high", "medium", "low"]),
  review_notes: z.string().describe("Anything the user should double-check, else empty string"),
});
export type Extraction = z.infer<typeof Extraction>;

/** Dollars (as read) to integer cents. Null stays null. */
export function toCents(dollars: number | null | undefined): number | null {
  if (dollars === null || dollars === undefined || !Number.isFinite(dollars)) return null;
  return Math.round(dollars * 100);
}

export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD.")
  .refine((s) => !Number.isNaN(Date.parse(s + "T00:00:00Z")), "That date doesn't exist.");

/** Parses "12.34", "$1,234.50" or "" from a form field into cents. */
export const moneyField = z
  .string()
  .trim()
  .transform((s, ctx) => {
    if (s === "") return null;
    const clean = s.replace(/[$,\s]/g, "");
    if (!/^-?\d+(\.\d{1,2})?$/.test(clean)) {
      ctx.addIssue({ code: "custom", message: `"${s}" is not an amount.` });
      return z.NEVER;
    }
    return Math.round(Number(clean) * 100);
  })
  .refine((c) => c === null || Math.abs(c) <= 100_000_000_00, "Amount is too large.");

/** What the user confirms on the review screen. Money in cents. */
export const ConfirmedDocument = z.object({
  document_kind: z.enum(["receipt", "bill", "sales_invoice", "other"]),
  vendor: z.string().trim().min(1, "Enter who issued the document.").max(120),
  vendor_tax_number: z.string().trim().max(40),
  document_number: z.string().trim().max(60),
  document_date: isoDate,
  due_date: z.union([z.literal(""), isoDate]),
  description: z.string().trim().max(200),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Use a 3-letter currency code."),
  subtotal_cents: moneyField,
  gst_cents: moneyField,
  hst_cents: moneyField,
  pst_cents: moneyField,
  qst_cents: moneyField,
  tip_cents: moneyField,
  total_cents: moneyField.refine((c) => c !== null, "Enter the total."),
  payment_method: z.string().trim().max(60),
  category: z.enum(CATEGORIES),
  notes: z.string().trim().max(500),
});
export type ConfirmedDocument = z.infer<typeof ConfirmedDocument>;

/** Form-field keys of ConfirmedDocument. */
export const CONFIRM_FIELDS = Object.keys(ConfirmedDocument.shape) as (keyof ConfirmedDocument)[];

/** Upload request from the browser, before the file itself is sent. */
export const NewDocument = z.object({
  businessId: z.uuid(),
  fileName: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .transform((s) => s.replace(/[\u0000-\u001f\\/]/g, "_")),
  mimeType: z.enum(DOCUMENT_MIMES),
  sizeBytes: z.number().int().positive(),
}).refine((d) => d.sizeBytes <= DOCUMENT_TYPES[d.mimeType].maxBytes, {
  message: FILE_TOO_LARGE,
  path: ["sizeBytes"],
});

/** Checks the first bytes of a file match its declared type. */
export function sniffMime(bytes: Uint8Array): DocumentMime | null {
  const at = (i: number, ...vals: number[]) => vals.every((v, k) => bytes[i + k] === v);
  if (at(0, 0x25, 0x50, 0x44, 0x46, 0x2d)) return "application/pdf"; // %PDF-
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp"; // RIFF....WEBP
  return null;
}

/** Turns the AI's reading into the review form's starting values. */
export function formDefaults(x: Extraction | null): Record<keyof ConfirmedDocument, string> {
  const amt = (v: number | null | undefined) => (v === null || v === undefined ? "" : (Math.round(v * 100) / 100).toFixed(2));
  const date = (s: string | undefined) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "");
  return {
    document_kind: x?.document_kind ?? "receipt",
    vendor: x?.vendor ?? "",
    vendor_tax_number: x?.vendor_tax_number ?? "",
    document_number: x?.document_number ?? "",
    document_date: date(x?.document_date),
    due_date: date(x?.due_date),
    description: x?.description ?? "",
    currency: (x?.currency || "CAD").toUpperCase().slice(0, 3),
    subtotal_cents: amt(x?.subtotal),
    gst_cents: amt(x?.gst),
    hst_cents: amt(x?.hst),
    pst_cents: amt(x?.pst),
    qst_cents: amt(x?.qst),
    tip_cents: amt(x?.tip),
    total_cents: amt(x?.total),
    payment_method: x?.payment_method ?? "",
    category: x?.category ?? "Other",
    notes: x?.review_notes ?? "",
  };
}

/**
 * Sanity checks shown on the review screen, in cents. Mirrors the checks the
 * Apps Script expense tracker ran.
 */
export function documentWarnings(d: Pick<ConfirmedDocument, "subtotal_cents" | "gst_cents" | "hst_cents" | "pst_cents" | "qst_cents" | "tip_cents" | "total_cents" | "document_date" | "currency">, today: string): string[] {
  const w: string[] = [];
  const parts = [d.subtotal_cents, d.gst_cents, d.hst_cents, d.pst_cents, d.qst_cents, d.tip_cents];
  if (d.subtotal_cents !== null && d.total_cents !== null) {
    const sum = parts.reduce<number>((a, c) => a + (c ?? 0), 0);
    if (Math.abs(sum - d.total_cents) > 2) {
      w.push(`Subtotal plus taxes and tip is ${(sum / 100).toFixed(2)}, but the total is ${(d.total_cents / 100).toFixed(2)}.`);
    }
  }
  if ((d.gst_cents ?? 0) > 0 && (d.hst_cents ?? 0) > 0) w.push("Both GST and HST are filled in. A document usually has one or the other.");
  if (d.document_date > today) w.push("The date is in the future.");
  if (d.currency !== "CAD") w.push(`This is in ${d.currency}. Use the CAD amount from your card or bank statement for your books.`);
  return w;
}
