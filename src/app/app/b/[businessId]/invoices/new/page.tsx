import { Suspense } from "react";
import Link from "next/link";
import { z } from "zod";
import { loadBusiness } from "@/lib/page-business";
import { addDays, nextInvoiceNumber } from "@/lib/invoices";
import { invoiceFromExtraction } from "@/lib/invoice-import";
import type { Extraction } from "@/lib/documents";
import { InvoiceEditor, type ImportInfo } from "../invoice-editor";
import { editorData } from "../load-editor";

type Props = PageProps<"/app/b/[businessId]/invoices/new">;

async function NewInvoice({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { businessId } = await params;
  const { from } = await searchParams;
  const { supabase, biz, today } = await loadBusiness(businessId, "id, name, province, payment_terms_days");
  const terms = Number(biz.payment_terms_days ?? 30);
  const sourceId = typeof from === "string" && z.uuid().safeParse(from).success ? from : null;
  const [{ clients, rates }, { data: nums }, { data: doc }] = await Promise.all([
    editorData(supabase, businessId, today),
    supabase.from("invoices").select("invoice_number").eq("business_id", businessId),
    sourceId
      ? supabase.from("documents").select("id, file_name, status, extracted, error").eq("id", sourceId).eq("business_id", businessId).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const suggested = nextInvoiceNumber((nums ?? []).map((n) => n.invoice_number));

  let initial = { client_id: "", invoice_number: suggested, issue_date: today, due_date: addDays(today, terms), notes: "",
    lines: [{ description: "", quantity: "1", unit_price: "", pst_applies: false }] };
  let newClient = null;
  let importInfo: ImportInfo | undefined;
  let matchedName: string | null = null;
  if (doc) {
    const imp = invoiceFromExtraction(doc.extracted as Partial<Extraction> | null, clients, { today, termsDays: terms, suggestedNumber: suggested });
    initial = { client_id: imp.client_id, invoice_number: imp.invoice_number, issue_date: imp.issue_date, due_date: imp.due_date, notes: imp.notes, lines: imp.lines };
    newClient = imp.new_client;
    matchedName = clients.find((c) => c.id === imp.client_id)?.name ?? null;
    importInfo = { sourceDocumentId: doc.status === "needs_review" || doc.status === "confirmed" ? doc.id : null, printed: imp.printed };
  }
  const taken = doc && (nums ?? []).some((n) => n.invoice_number.toLowerCase() === initial.invoice_number.toLowerCase());

  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 p-6">
      <header className="space-y-1">
        <Link href={`/app/b/${businessId}/invoices`} className="text-sm text-sky-700 hover:underline">← Invoices</Link>
        <h1 className="text-2xl font-semibold">{doc ? "Check the imported invoice" : "New invoice"}</h1>
        {!doc && (
          <p className="text-slate-600">
            Have it as a PDF already? <Link href={`/app/b/${businessId}/invoices/import`} className="font-medium text-sky-700 hover:underline">Import from PDF</Link>
          </p>
        )}
      </header>
      {doc && (
        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 text-sm">
          <p>
            Read from <Link href={`/app/b/${businessId}/documents/${doc.id}`} className="font-medium text-sky-700 hover:underline">{doc.file_name}</Link>.{" "}
            {matchedName ? <>Matched to your client <strong>{matchedName}</strong>.</> : newClient?.name ? <>A new client, <strong>{newClient.name}</strong>, will be added.</> : null}
          </p>
          {doc.error && <p className="rounded-lg bg-amber-50 p-3 text-amber-900">{doc.error}</p>}
          {taken && <p className="rounded-lg bg-amber-50 p-3 text-amber-900">Invoice {initial.invoice_number} is already in the app. If this is the same invoice, you don&apos;t need to import it again.</p>}
        </div>
      )}
      <InvoiceEditor businessId={businessId} invoiceId={null} clients={clients} rates={rates} businessProvince={biz.province} termsDays={terms}
        initial={initial} newClient={newClient} importInfo={importInfo} />
    </main>
  );
}

export default function NewInvoicePage({ params, searchParams }: Props) {
  return <Suspense fallback={<main className="mx-auto w-full max-w-5xl p-6 text-slate-600">Loading…</main>}><NewInvoice params={params} searchParams={searchParams} /></Suspense>;
}
