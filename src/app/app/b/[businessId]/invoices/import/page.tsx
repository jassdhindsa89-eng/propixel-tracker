import { Suspense } from "react";
import Link from "next/link";
import { loadBusiness } from "@/lib/page-business";
import { UploadForm } from "../../documents/upload-form";

async function ImportInvoice({ params }: { params: PageProps<"/app/b/[businessId]/invoices/import">["params"] }) {
  const { businessId } = await params;
  await loadBusiness(businessId);
  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 p-6">
      <header className="space-y-1">
        <Link href={`/app/b/${businessId}/invoices`} className="text-sm text-sky-700 hover:underline">← Invoices</Link>
        <h1 className="text-2xl font-semibold">Import an invoice</h1>
        <p className="text-slate-600">For invoices you already made elsewhere, such as in Word or your old tracker. Take a photo or choose one PDF at a time.</p>
      </header>
      <UploadForm businessId={businessId} mode="invoice" />
      <p className="text-sm text-slate-500">
        Only the PDF is sent to the AI to read it. The original is kept with your documents.
      </p>
    </main>
  );
}

export default function ImportInvoicePage({ params }: PageProps<"/app/b/[businessId]/invoices/import">) {
  return <Suspense fallback={<main className="mx-auto w-full max-w-3xl p-6 text-slate-600">Loading…</main>}><ImportInvoice params={params} /></Suspense>;
}
