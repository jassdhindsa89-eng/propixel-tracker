import { z } from "zod";
import { CATEGORIES, isoDate, moneyField } from "./documents";

export type Category = (typeof CATEGORIES)[number];
export const MEALS: Category = "Meals & entertainment";

/** One ledger row as read from the database. Money in cents. */
export type Expense = {
  id: string;
  source: "document" | "manual" | "import";
  document_id: string | null;
  expense_date: string;
  vendor: string;
  description: string;
  category: string;
  currency: string;
  subtotal_cents: number | null;
  gst_cents: number;
  hst_cents: number;
  pst_cents: number;
  qst_cents: number;
  tip_cents: number;
  total_cents: number;
  payment_method: string;
  notes: string;
};
export const EXPENSE_COLUMNS =
  "id, source, document_id, expense_date, vendor, description, category, currency, subtotal_cents, gst_cents, hst_cents, pst_cents, qst_cents, tip_cents, total_cents, payment_method, notes";

const blank = (v: unknown) => v ?? "";
const amount = z.preprocess(blank, moneyField);
const zeroIfBlank = amount.transform((c) => c ?? 0).refine((c) => c >= 0, "Amounts can't be negative.");

/** A manual or imported expense. Money arrives as text ("12.34") and is stored in cents. */
export const ExpenseInput = z
  .object({
    expense_date: isoDate,
    vendor: z.string().trim().min(1, "Enter the vendor.").max(120),
    description: z.string().trim().max(200).default(""),
    category: z.enum(CATEGORIES),
    currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Use a 3-letter currency code.").default("CAD"),
    subtotal_cents: amount.refine((c) => c === null || c >= 0, "Amounts can't be negative."),
    gst_cents: zeroIfBlank,
    hst_cents: zeroIfBlank,
    pst_cents: zeroIfBlank,
    qst_cents: zeroIfBlank,
    tip_cents: zeroIfBlank,
    total_cents: amount.refine((c) => c !== null && c >= 0, "Enter the total."),
    payment_method: z.string().trim().max(60).default(""),
    notes: z.string().trim().max(500).default(""),
  })
  .transform((e) => ({ ...e, total_cents: e.total_cents as number }));
export type ExpenseInput = z.infer<typeof ExpenseInput>;
export const EXPENSE_FIELDS = Object.keys(ExpenseInput.in.shape) as (keyof z.input<typeof ExpenseInput>)[];

/**
 * GST/HST input tax credit an expense supports, in cents. Meals and
 * entertainment are limited to 50% (ITA s.67.1 / ETA s.236). Only CAD
 * amounts count; foreign-currency rows need converting first.
 * This is an estimate for the user and their accountant, not a filing.
 */
export function itcCents(e: Pick<Expense, "gst_cents" | "hst_cents" | "category" | "currency">): number {
  if (e.currency !== "CAD") return 0;
  const tax = (e.gst_cents ?? 0) + (e.hst_cents ?? 0);
  return e.category === MEALS ? Math.round(tax / 2) : tax;
}

export type Totals = { count: number; total: number; gstHst: number; itc: number; pst: number; qst: number };
const empty = (): Totals => ({ count: 0, total: 0, gstHst: 0, itc: 0, pst: 0, qst: 0 });
function add(t: Totals, e: Expense) {
  t.count += 1;
  t.total += e.total_cents;
  t.gstHst += e.gst_cents + e.hst_cents;
  t.itc += itcCents(e);
  t.pst += e.pst_cents;
  t.qst += e.qst_cents;
}

/** Year summary: totals, by month (1-12), by category, top vendors. CAD rows only. */
export function summarize(rows: Expense[]) {
  const cad = rows.filter((r) => r.currency === "CAD");
  const all = empty();
  const months = Array.from({ length: 12 }, empty);
  const cats = new Map<string, Totals & { months: number[] }>();
  const vendors = new Map<string, { vendor: string; total: number; count: number }>();
  for (const e of cad) {
    add(all, e);
    const m = Number(e.expense_date.slice(5, 7)) - 1;
    add(months[m]!, e);
    const c = cats.get(e.category) ?? { ...empty(), months: Array(12).fill(0) };
    add(c, e);
    c.months[m]! += e.total_cents;
    cats.set(e.category, c);
    const key = e.vendor.trim().toLowerCase();
    const v = vendors.get(key) ?? { vendor: e.vendor.trim(), total: 0, count: 0 };
    v.total += e.total_cents;
    v.count += 1;
    vendors.set(key, v);
  }
  return {
    all,
    months,
    categories: [...cats.entries()].map(([category, t]) => ({ category, ...t })).sort((a, b) => b.total - a.total),
    vendors: [...vendors.values()].sort((a, b) => b.total - a.total),
    otherCurrency: rows.length - cad.length,
  };
}

/** Maps a category name from an old spreadsheet to one of ours. */
export function mapCategory(raw: string): Category {
  const s = raw.trim().toLowerCase();
  const exact = CATEGORIES.find((c) => c.toLowerCase() === s);
  if (exact) return exact;
  const rules: [RegExp, Category][] = [
    [/meal|entertain|restaurant|coffee/, "Meals & entertainment"],
    [/software|subscription|saas|cloud|hosting|domain|licen[cs]e key/, "Software & subscriptions"],
    [/subcontract|contractor/, "Contractors & subcontractors"],
    [/training|certif|course|education|exam/, "Continuing education"],
    [/bank|merchant|interest|stripe|paypal fee/, "Bank charges & interest"],
    [/advertis|marketing|promo/, "Advertising & marketing"],
    [/phone|internet|mobile|telecom|cell/, "Phone & internet"],
    [/travel|hotel|flight|air|lodging/, "Travel"],
    [/vehicle|fuel|gas|parking|auto|car/, "Vehicle & fuel"],
    [/hardware|equipment|computer|laptop/, "Equipment (capital)"],
    [/tool|supplies|cable|parts/, "Professional supplies"],
    [/office/, "Office supplies"],
    [/insurance/, "Insurance"],
    [/rent|lease/, "Rent"],
    [/legal|accounting|bookkeep|professional fee|consult/, "Professional fees"],
    [/member|dues|licen|permit|association/, "Memberships, licences & dues"],
    [/repair|maintenance/, "Repairs & maintenance"],
    [/utilit|hydro|electric/, "Utilities"],
  ];
  return rules.find(([re]) => re.test(s))?.[1] ?? "Other";
}

/** Finds which spreadsheet column holds each field, by header name. */
export function mapHeaders(headers: string[]): Partial<Record<keyof z.input<typeof ExpenseInput>, string>> {
  const norm = (h: string) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const want: [keyof z.input<typeof ExpenseInput>, RegExp][] = [
    ["expense_date", /^(date|expense date|receipt date|transaction date)$/],
    ["vendor", /^(vendor|supplier|merchant|payee|store)( name)?$/],
    ["category", /^(category|type|expense category)$/],
    ["description", /^(description|details|item|items|memo)$/],
    ["subtotal_cents", /^(subtotal|sub total|amount before tax|pre tax)$/],
    ["gst_cents", /^gst( paid)?$/],
    ["hst_cents", /^hst( paid)?$/],
    ["pst_cents", /^pst( paid)?$/],
    ["qst_cents", /^qst( paid)?$/],
    ["tip_cents", /^tips?$/],
    ["total_cents", /^(total|amount|total paid|total amount)$/],
    ["payment_method", /^(payment|payment method|paid with|card)$/],
    ["notes", /^(notes?|comments?)$/],
  ];
  const out: Partial<Record<keyof z.input<typeof ExpenseInput>, string>> = {};
  for (const [field, re] of want) {
    const h = headers.find((x) => re.test(norm(x)));
    if (h) out[field] = h;
  }
  return out;
}

/** Turns spreadsheet dates like 2026-03-05, 03/05/2026 or "Mar 5, 2026" into YYYY-MM-DD. */
export function normalizeDate(raw: string): string {
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const ymd = s.match(/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/);
  if (ymd) return `${ymd[1]}-${ymd[2]!.padStart(2, "0")}-${ymd[3]!.padStart(2, "0")}`;
  // Google Sheets in Canada exports M/D/YYYY by default.
  const mdy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (mdy) return `${mdy[3]}-${mdy[1]!.padStart(2, "0")}-${mdy[2]!.padStart(2, "0")}`;
  const t = Date.parse(s + " 12:00 UTC");
  return Number.isNaN(t) ? s : new Date(t).toISOString().slice(0, 10);
}

/** Stops a spreadsheet from running a cell as a formula (CSV injection). */
export function safeCell(v: string): string {
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
}
