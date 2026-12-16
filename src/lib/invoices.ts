import { z } from "zod";
import { PROVINCES } from "./business";
import { isoDate, moneyField } from "./documents";
import type { TaxRate } from "./tax";

const provinceCodes = PROVINCES.map(([c]) => c) as [string, ...string[]];

export const ClientInput = z.object({
  name: z.string().trim().min(1, "Enter the client's name.").max(120),
  email: z.union([z.literal(""), z.email("Check the email address.").max(200)]),
  address: z.string().trim().max(300),
  province: z.union([z.literal(""), z.enum(provinceCodes)]),
  notes: z.string().trim().max(500),
});
export type ClientInput = z.infer<typeof ClientInput>;

export const LineInput = z.object({
  description: z.string().trim().min(1, "Describe the line.").max(500),
  quantity: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "Quantity: a number with up to 2 decimals.")
    .refine((q) => Number(q) > 0 && Number(q) <= 1_000_000, "Quantity must be more than 0."),
  unit_price_cents: moneyField.refine((c) => c !== null && c >= 0, "Enter a price."),
  pst_applies: z.boolean(),
});

export const InvoiceInput = z
  .object({
    client_id: z.uuid("Choose a client."),
    invoice_number: z.string().trim().min(1, "Enter an invoice number.").max(30),
    issue_date: isoDate,
    due_date: isoDate,
    notes: z.string().trim().max(1000),
    lines: z.array(LineInput).min(1, "Add at least one line.").max(200),
  })
  .refine((i) => i.due_date >= i.issue_date, { message: "The due date can't be before the invoice date.", path: ["due_date"] });
export type InvoiceInput = z.infer<typeof InvoiceInput>;

/** Same arithmetic as public.save_invoice, for the live preview only. */
export function previewTotals(lines: { quantity: number; unitCents: number; pst: boolean }[], rate: TaxRate) {
  let sub = 0;
  let pstBase = 0;
  for (const l of lines) {
    const amount = Math.round(l.quantity * l.unitCents);
    sub += amount;
    if (l.pst) pstBase += amount;
  }
  const gst = Math.round(sub * rate.gst);
  const hst = Math.round(sub * rate.hst);
  const pst = Math.round(pstBase * rate.pst);
  const qst = Math.round(pstBase * rate.qst);
  return { sub, gst, hst, pst, qst, total: sub + gst + hst + pst + qst };
}

/** Suggests the next number: the highest trailing number used, plus one, keeping its prefix. */
export function nextInvoiceNumber(existing: string[]): string {
  let best: { prefix: string; n: number; width: number } | null = null;
  for (const s of existing) {
    const m = s.match(/^(.*?)(\d+)$/);
    if (!m) continue;
    const n = Number(m[2]);
    if (!best || n > best.n) best = { prefix: m[1]!, n, width: m[2]!.length };
  }
  if (!best) return "INV-1001";
  return best.prefix + String(best.n + 1).padStart(best.width, "0");
}

export type InvoiceState = "draft" | "outstanding" | "overdue" | "paid" | "void";
export function invoiceState(status: string, balance: number, due: string, today: string): InvoiceState {
  if (status === "draft") return "draft";
  if (status === "void") return "void";
  if (balance <= 0) return "paid";
  return due < today ? "overdue" : "outstanding";
}

export const AGING = ["Not due yet", "1–30 days late", "31–60 days late", "61–90 days late", "90+ days late"] as const;
/** Bucket for money owed, by days past the due date. */
export function agingBucket(due: string, today: string): number {
  const days = Math.floor((Date.parse(today + "T00:00:00Z") - Date.parse(due + "T00:00:00Z")) / 86_400_000);
  if (days <= 0) return 0;
  if (days <= 30) return 1;
  if (days <= 60) return 2;
  if (days <= 90) return 3;
  return 4;
}

export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(iso + "T00:00:00Z") + days * 86_400_000).toISOString().slice(0, 10);
}

/** Quarters for the GST/HST return worksheet. */
export function quarterRange(year: string, q: number): [string, string] {
  const start = `${year}-${String((q - 1) * 3 + 1).padStart(2, "0")}-01`;
  const endMonth = q * 3;
  const last = new Date(Date.UTC(+year, endMonth, 0)).getUTCDate();
  return [start, `${year}-${String(endMonth).padStart(2, "0")}-${last}`];
}
