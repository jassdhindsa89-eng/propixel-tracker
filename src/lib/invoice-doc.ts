import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PROVINCES } from "./business";

/** Everything needed to print or email one invoice. */
export type InvoiceDoc = {
  business: { name: string; address: string; email: string; phone: string; gst_number: string; pst_number: string; qst_number: string; invoice_footer: string };
  client: { name: string; email: string; address: string };
  invoice: {
    id: string; number: string; issue_date: string; due_date: string; status: string; province: string; provinceName: string; notes: string;
    subtotal: number; gst: number; hst: number; pst: number; qst: number; total: number; paid: number; balance: number;
  };
  lines: { description: string; quantity: number; unit: number; amount: number; pstExempt: boolean }[];
};

/** Loads an invoice through RLS, so only members of the business get it. */
export async function loadInvoiceDoc(supabase: SupabaseClient, businessId: string, invoiceId: string): Promise<InvoiceDoc | null> {
  const [{ data: biz }, { data: inv }] = await Promise.all([
    supabase.from("businesses").select("name, address, email, phone, gst_number, pst_number, qst_number, invoice_footer").eq("id", businessId).single(),
    supabase
      .from("invoices")
      .select("*, clients(name, email, address), invoice_lines(position, description, quantity, unit_price_cents, pst_applies, amount_cents), invoice_payments(amount_cents)")
      .eq("id", invoiceId).eq("business_id", businessId).single(),
  ]);
  if (!biz || !inv) return null;
  const client = Array.isArray(inv.clients) ? inv.clients[0] : inv.clients;
  const paid = (inv.invoice_payments ?? []).reduce((s: number, p: { amount_cents: number }) => s + p.amount_cents, 0);
  const anyPst = inv.pst_cents + inv.qst_cents > 0;
  const s = (v: unknown) => (typeof v === "string" ? v : "");
  return {
    business: {
      name: biz.name, address: s(biz.address), email: s(biz.email), phone: s(biz.phone), gst_number: s(biz.gst_number),
      pst_number: s(biz.pst_number), qst_number: s(biz.qst_number), invoice_footer: s(biz.invoice_footer),
    },
    client: { name: client?.name ?? "", email: client?.email ?? "", address: client?.address ?? "" },
    invoice: {
      id: inv.id, number: inv.invoice_number, issue_date: inv.issue_date, due_date: inv.due_date, status: inv.status,
      province: inv.province, provinceName: PROVINCES.find(([c]) => c === inv.province)?.[1] ?? inv.province, notes: inv.notes ?? "",
      subtotal: inv.subtotal_cents, gst: inv.gst_cents, hst: inv.hst_cents, pst: inv.pst_cents, qst: inv.qst_cents,
      total: inv.total_cents, paid, balance: inv.total_cents - paid,
    },
    lines: [...(inv.invoice_lines ?? [])]
      .sort((a: { position: number }, b: { position: number }) => a.position - b.position)
      .map((l: { description: string; quantity: number | string; unit_price_cents: number; amount_cents: number; pst_applies: boolean }) => ({
        description: l.description, quantity: Number(l.quantity), unit: l.unit_price_cents, amount: l.amount_cents, pstExempt: anyPst && !l.pst_applies,
      })),
  };
}

/** "Mar 4, 2027" for a YYYY-MM-DD date, without time-zone drift. */
export function longDate(iso: string): string {
  return new Date(iso + "T12:00:00Z").toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export function pdfFileName(doc: InvoiceDoc): string {
  const clean = (s: string) => s.replace(/[^\w.-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  return `${clean(doc.invoice.number) || "invoice"}_${clean(doc.client.name) || "client"}.pdf`;
}
