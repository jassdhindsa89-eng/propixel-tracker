import { Suspense } from "react";
import Link from "next/link";
import { loadBusiness } from "@/lib/page-business";
import { addDays, nextInvoiceNumber } from "@/lib/invoices";
import { InvoiceEditor } from "../invoice-editor";
import { editorData } from "../load-editor";

async function NewInvoice({ params }: { params: PageProps<"/app/b/[businessId]/invoices/new">["params"] }) {
  const { businessId } = await params;
  const { supabase, biz, today } = await loadBusiness(businessId, "id, name, province, payment_terms_days");
  const terms = Number(biz.payment_terms_days ?? 30);
  const [{ clients, rates }, { data: nums }] = await Promise.all([
    editorData(supabase, businessId, today),
    supabase.from("invoices").select("invoice_number").eq("business_id", businessId),
  ]);
  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 p-6">
      <header className="space-y-1">
        <Link href={`/app/b/${businessId}/invoices`} className="text-sm text-sky-700 hover:underline">← Invoices</Link>
        <h1 className="text-2xl font-semibold">New invoice</h1>
      </header>
      {clients.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-600">
          Add your first client before creating an invoice. <Link href={`/app/b/${businessId}/clients`} className="font-medium text-sky-700 hover:underline">Add a client</Link>
        </p>
      ) : (
        <InvoiceEditor businessId={businessId} invoiceId={null} clients={clients} rates={rates} businessProvince={biz.province} termsDays={terms}
          initial={{ client_id: "", invoice_number: nextInvoiceNumber((nums ?? []).map((n) => n.invoice_number)), issue_date: today,
            due_date: addDays(today, terms), notes: "", lines: [{ description: "", quantity: "1", unit_price: "", pst_applies: false }] }} />
      )}
    </main>
  );
}

export default function NewInvoicePage({ params }: PageProps<"/app/b/[businessId]/invoices/new">) {
  return <Suspense fallback={<main className="mx-auto w-full max-w-5xl p-6 text-slate-600">Loading…</main>}><NewInvoice params={params} /></Suspense>;
}
