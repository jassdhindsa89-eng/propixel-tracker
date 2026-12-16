import { z } from "zod";
import { PROVINCES } from "./business";
import { addDays } from "./invoices";
import type { Extraction } from "./documents";

/** A client typed in on the invoice form, created when the invoice is saved. */
export type NewClientDraft = { name: string; email: string; address: string; province: string; notes: string };

export type EditorLine = { description: string; quantity: string; unit_price: string; pst_applies: boolean };

/** What the invoice editor starts with when an invoice PDF is imported. */
export type ImportedInvoice = {
  client_id: string;
  new_client: NewClientDraft | null;
  invoice_number: string;
  issue_date: string;
  due_date: string;
  notes: string;
  lines: EditorLine[];
  /** Totals printed on the PDF, in cents, to compare with what the app works out. */
  printed: { subtotal: number | null; tax: number | null; total: number | null };
};

const provinceCodes = new Set(PROVINCES.map(([c]) => c as string));
const SUFFIXES = /\b(incorporated|inc|ltd|limited|corp|corporation|co|company|llc|llp|lp|professional corporation|pc|prec)\b/g;

/** "Ivash Dental Inc." and "IVASH DENTAL" compare equal. */
export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(SUFFIXES, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The existing client with the same name, if there is exactly one. */
export function matchClient<T extends { id: string; name: string }>(name: string, clients: T[]): T | null {
  const key = normalizeName(name);
  if (!key) return null;
  const hits = clients.filter((c) => normalizeName(c.name) === key);
  return hits.length === 1 ? hits[0]! : null;
}

const iso = (s: string | undefined) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z")) ? s : "");
const cents = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(v) ? null : Math.round(v * 100));
const dollars = (c: number) => (c / 100).toFixed(2);
const qty = (q: number) => String(Math.round(q * 100) / 100);

/**
 * Turns the AI's reading of an invoice PDF into the editor's starting values.
 * Older readings may lack the newer fields, so everything is optional here.
 */
export function invoiceFromExtraction(
  x: Partial<Extraction> | null,
  clients: { id: string; name: string }[],
  opts: { today: string; termsDays: number; suggestedNumber: string },
): ImportedInvoice {
  const issue = iso(x?.document_date) || opts.today;
  let due = iso(x?.due_date) || addDays(issue, opts.termsDays);
  if (due < issue) due = issue;

  const chargedPst = (x?.pst ?? 0) > 0 || (x?.qst ?? 0) > 0;
  const lines: EditorLine[] = [];
  for (const l of x?.line_items ?? []) {
    const desc = (l.description ?? "").replace(/\s+/g, " ").trim().slice(0, 500);
    const amount = cents(l.amount);
    const q = l.quantity !== null && l.quantity !== undefined && l.quantity > 0 ? l.quantity : 1;
    let unit = cents(l.unit_price);
    if (unit === null && amount !== null) unit = Math.round(amount / q);
    // Discounts and credits can't be invoice lines; they are flagged instead.
    if (!desc || unit === null || unit < 0) continue;
    lines.push({ description: desc, quantity: qty(q), unit_price: dollars(unit), pst_applies: chargedPst });
    if (lines.length === 200) break;
  }
  if (lines.length === 0) {
    const sub = cents(x?.subtotal) ?? cents(x?.total);
    lines.push({
      description: (x?.description ?? "").trim().slice(0, 500),
      quantity: "1",
      unit_price: sub === null ? "" : dollars(sub),
      pst_applies: chargedPst,
    });
  }

  const name = (x?.customer ?? "").trim().slice(0, 120);
  const match = name ? matchClient(name, clients) : null;
  const province = (x?.customer_province ?? "").trim().toUpperCase();
  const email = (x?.customer_email ?? "").trim();
  const phone = (x?.customer_phone ?? "").trim();
  const new_client: NewClientDraft | null = match
    ? null
    : {
        name,
        email: z.email().safeParse(email).success ? email.slice(0, 200) : "",
        address: (x?.customer_address ?? "").replace(/\s+/g, " ").trim().slice(0, 300),
        province: provinceCodes.has(province) ? province : "",
        notes: phone ? `Phone: ${phone}`.slice(0, 500) : "",
      };

  const taxes = [x?.gst, x?.hst, x?.pst, x?.qst].map(cents);
  return {
    client_id: match?.id ?? "",
    new_client,
    invoice_number: (x?.document_number ?? "").trim().slice(0, 30) || opts.suggestedNumber,
    issue_date: issue,
    due_date: due,
    notes: "",
    lines,
    printed: {
      subtotal: cents(x?.subtotal),
      tax: taxes.every((t) => t === null) ? null : taxes.reduce<number>((a, t) => a + (t ?? 0), 0),
      total: cents(x?.total),
    },
  };
}
