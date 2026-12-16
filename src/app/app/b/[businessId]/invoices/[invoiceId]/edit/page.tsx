import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { loadBusiness } from "@/lib/page-business";
import { InvoiceEditor } from "../../invoice-editor";
import { editorData } from "../../load-editor";

type Params = PageProps<"/app/b/[businessId]/invoices/[invoiceId]/edit">["params"];

async function EditInvoice({ params }: { params: Params }) {
  const { businessId, invoiceId } = await params;
  if (!z.uuid().safeParse(invoiceId).success) notFound();
  const { supabase, biz, today } = await loadBusiness(businessId, "id, name, province, payment_terms_days");
  const { data: inv } = await supabase
    .from("invoices")
    .select("id, status, client_id, invoice_number, issue_date, due_date, notes, invoice_lines(position, description, quantity, unit_price_cents, pst_applies)")
    .eq("id", invoiceId).eq("business_id", businessId).single();
  if (!inv) notFound();
  if (inv.status !== "draft") redirect(`/app/b/${businessId}/invoices/${invoiceId}`);
  const { clients, rates } = await editorData(supabase, businessId, today);
  const lines = [...(inv.invoice_lines ?? [])].sort((a, b) => a.position - b.position).map((l) => ({
    description: l.description, quantity: String(+l.quantity), unit_price: (l.unit_price_cents / 100).toFixed(2), pst_applies: l.pst_applies,
  }));
  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 p-6">
      <header className="space-y-1">
        <Link href={`/app/b/${businessId}/invoices/${invoiceId}`} className="text-sm text-sky-700 hover:underline">← Back to invoice</Link>
        <h1 className="text-2xl font-semibold">Edit {inv.invoice_number}</h1>
      </header>
      <InvoiceEditor businessId={businessId} invoiceId={invoiceId} clients={clients} rates={rates} businessProvince={biz.province}
        termsDays={Number(biz.payment_terms_days ?? 30)}
        initial={{ client_id: inv.client_id, invoice_number: inv.invoice_number, issue_date: inv.issue_date, due_date: inv.due_date, notes: inv.notes, lines }} />
    </main>
  );
}

export default function EditInvoicePage({ params }: PageProps<"/app/b/[businessId]/invoices/[invoiceId]/edit">) {
  return <Suspense fallback={<main className="mx-auto w-full max-w-5xl p-6 text-slate-600">Loading…</main>}><EditInvoice params={params} /></Suspense>;
}
