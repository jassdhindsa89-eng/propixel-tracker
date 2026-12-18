import { z } from "zod";

/** Colours used when a business hasn't picked its own. */
export const DEFAULT_BRAND = "#0f2f5f";
export const DEFAULT_ACCENT = "#0284c7";
export const LOGO_MAX_CHARS = 400_000;

/** Blank invoice templates sent to the reader. */
export const TEMPLATE_MAX_BYTES = 3 * 1024 * 1024;

const hex = z
  .string()
  .trim()
  .toLowerCase()
  .transform((s) => (s && !s.startsWith("#") ? `#${s}` : s))
  .pipe(z.union([z.literal(""), z.string().regex(/^#[0-9a-f]{6}$/, "Colour: use the form #1a2b3c.")]));

/** What the Invoice design form saves. Mirrors the checks in the database. */
export const InvoiceDesign = z.object({
  legal_name: z.string().trim().max(120),
  website: z.string().trim().max(120),
  registration_note: z.string().trim().max(120),
  tagline: z.string().trim().max(200),
  brand_color: hex,
  accent_color: hex,
  logo_data_url: z
    .string()
    .max(LOGO_MAX_CHARS, "The logo is too large. Try a smaller image.")
    .regex(/^(|data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2})$/, "The logo must be a PNG or JPEG image."),
  payment_methods: z.string().trim().max(2000),
  invoice_footer: z.string().trim().max(1000),
  invoice_notes: z.string().trim().max(1000),
});
export type InvoiceDesign = z.infer<typeof InvoiceDesign>;

/** What the AI reads off a template. Everything is optional text. */
export const TemplateReading = z.object({
  legal_name: z.string().describe("Legal or registered company name as printed, e.g. ACME DENTAL INC."),
  website: z.string().describe("Website as printed, without https://"),
  registration_note: z.string().describe("Company or incorporation number line other than GST/HST, e.g. BC Inc. No. BC1234567"),
  tagline: z.string().describe("Short slogan or footer band text"),
  brand_color: z.string().describe("Main dark brand colour as #rrggbb, e.g. table header or title colour"),
  accent_color: z.string().describe("Secondary bright colour as #rrggbb, e.g. badges or highlights"),
  payment_methods: z
    .string()
    .describe("Each payment method as a block: a heading line, then its details. Blank line between blocks. Keep blanks to fill in as ___."),
  thank_you_note: z.string().describe("Closing or terms paragraph, e.g. thank-you text and billing period terms"),
  invoice_notes: z.string().describe("Other notes, one per line as 'Label: text', e.g. late payment interest, billing contact, support contact"),
});
export type TemplateReading = z.infer<typeof TemplateReading>;

/** Turns a template reading into form values, keeping only what is valid. */
export function designFromReading(r: TemplateReading): Partial<InvoiceDesign> {
  const out: Partial<InvoiceDesign> = {};
  const put = <K extends keyof InvoiceDesign>(k: K, v: string, max: number) => {
    const t = v.trim();
    if (t) out[k] = t.slice(0, max) as InvoiceDesign[K];
  };
  put("legal_name", r.legal_name, 120);
  put("website", r.website.replace(/^https?:\/\//i, "").replace(/\/$/, ""), 120);
  put("registration_note", r.registration_note, 120);
  put("tagline", r.tagline, 200);
  put("payment_methods", r.payment_methods, 2000);
  put("invoice_footer", r.thank_you_note, 1000);
  put("invoice_notes", r.invoice_notes, 1000);
  for (const k of ["brand_color", "accent_color"] as const) {
    const c = hex.safeParse(r[k]);
    if (c.success && c.data) out[k] = c.data;
  }
  return out;
}

/** "Interac e-Transfer\nSend to ..." blocks, split on blank lines. */
export function paymentBlocks(text: string): { title: string; lines: string[] }[] {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((b) => b.split("\n").map((l) => l.trim()).filter(Boolean))
    .filter((l) => l.length > 0)
    .map(([title, ...lines]) => ({ title, lines }));
}

/** "Late payments: interest at 1.5%" -> bold label + text. Lines without a short label stay plain. */
export function noteLines(text: string): { label: string; text: string }[] {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = /^([^:]{1,40}[?:])\s*(.*)$/.exec(l);
      // A URL's "https:" is not a label.
      if (m && !/https?:$/i.test(m[1])) return { label: m[1], text: m[2] };
      return { label: "", text: l };
    });
}

/** "Net 30", "Due on receipt", from the two dates. */
export function termsLabel(issue: string, due: string): string {
  const days = Math.round((Date.parse(due + "T12:00:00Z") - Date.parse(issue + "T12:00:00Z")) / 86_400_000);
  if (!Number.isFinite(days) || days <= 0) return "Due on receipt";
  return `Net ${days}`;
}

/** The tax rate as a label like "5%", only when the amounts show it cleanly. */
export function rateLabel(tax: number, base: number): string {
  if (tax <= 0 || base <= 0) return "";
  for (const r of [0.05, 0.06, 0.07, 0.08, 0.09975, 0.13, 0.14, 0.15]) {
    if (Math.abs(Math.round(base * r) - tax) <= 1) return `${+(r * 100).toFixed(3)}%`;
  }
  return "";
}
