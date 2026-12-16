import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { todayIn } from "@/lib/business";
import { formDefaults, type ConfirmedDocument, type Extraction } from "@/lib/documents";
import { ReviewForm } from "./review-form";

type Params = PageProps<"/app/b/[businessId]/documents/[documentId]">["params"];

/** Confirmed values back into form strings, for editing a saved document. */
function fromConfirmed(c: ConfirmedDocument): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(c)) {
    out[k] = k.endsWith("_cents") ? (v === null ? "" : ((v as number) / 100).toFixed(2)) : String(v ?? "");
  }
  return out;
}

async function Review({ params }: { params: Params }) {
  const { businessId, documentId } = await params;
  if (!z.uuid().safeParse(businessId).success || !z.uuid().safeParse(documentId).success) notFound();
  const { supabase } = await requireUser();

  const { data: doc } = await supabase
    .from("documents")
    .select("id, business_id, file_name, mime_type, storage_path, status, sha256, extracted, confirmed, error, businesses(name, province)")
    .eq("id", documentId)
    .eq("business_id", businessId)
    .single();
  if (!doc || (doc.status !== "needs_review" && doc.status !== "confirmed")) notFound();
  const biz = Array.isArray(doc.businesses) ? doc.businesses[0] : doc.businesses;

  const [{ data: signed }, { data: dupes }] = await Promise.all([
    supabase.storage.from("documents").createSignedUrl(doc.storage_path, 10 * 60),
    doc.sha256
      ? supabase.from("documents").select("id").eq("business_id", businessId).eq("sha256", doc.sha256).neq("id", doc.id).limit(1)
      : Promise.resolve({ data: [] as { id: string }[] }),
  ]);

  const x = doc.extracted as Extraction | null;
  const defaults = doc.confirmed ? fromConfirmed(doc.confirmed as ConfirmedDocument) : formDefaults(x);
  // An invoice this business issued belongs in Invoices, not in expenses.
  const kind = (doc.confirmed as ConfirmedDocument | null)?.document_kind ?? x?.document_kind;
  const number = (doc.confirmed as ConfirmedDocument | null)?.document_number ?? x?.document_number ?? "";
  const { data: inInvoices } = kind === "sales_invoice" && number
    ? await supabase.from("invoices").select("id").eq("business_id", businessId).eq("invoice_number", number).maybeSingle()
    : { data: null };

  return (
    <main className="mx-auto grid w-full max-w-6xl gap-6 p-6 lg:grid-cols-2">
      <section className="space-y-3">
        <Link href={`/app/b/${businessId}/documents`} className="text-sm text-sky-700">← {biz?.name ?? "Documents"}</Link>
        <h1 className="text-xl font-semibold">Check the details</h1>
        {signed?.signedUrl &&
          (doc.mime_type === "application/pdf" ? (
            <object data={signed.signedUrl} type="application/pdf" className="h-[70vh] w-full rounded-xl border border-slate-200">
              <a href={signed.signedUrl} className="text-sky-700">Open the PDF</a>
            </object>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, not worth optimizing
            <img src={signed.signedUrl} alt={doc.file_name} className="w-full rounded-xl border border-slate-200" />
          ))}
      </section>
      <section className="space-y-3 lg:pt-12">
        {doc.error && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{doc.error}</p>}
        {kind === "sales_invoice" && (
          <p className="rounded-lg bg-sky-50 p-3 text-sm text-sky-900">
            {inInvoices ? (
              <>This invoice is in your invoices. <Link className="font-medium underline" href={`/app/b/${businessId}/invoices/${inInvoices.id}`}>Open invoice {number}</Link></>
            ) : (
              <>This looks like an invoice you sent. <Link className="font-medium underline" href={`/app/b/${businessId}/invoices/new?from=${doc.id}`}>Add it to Invoices</Link> to track what the client owes. The client is created for you.</>
            )}
          </p>
        )}
        {x?.confidence === "low" && !doc.confirmed && (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">The AI wasn&apos;t confident about this one. Check every field.</p>
        )}
        {dupes && dupes.length > 0 && (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            This exact file was uploaded before.{" "}
            <Link className="underline" href={`/app/b/${businessId}/documents/${dupes[0].id}`}>See the earlier one</Link>.
          </p>
        )}
        <ReviewForm documentId={doc.id} defaults={defaults} today={todayIn(biz?.province ?? "ON")} saved={doc.status === "confirmed"} />
      </section>
    </main>
  );
}

export default function ReviewPage({ params }: PageProps<"/app/b/[businessId]/documents/[documentId]">) {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-6xl p-6 text-slate-600">Loading…</main>}>
      <Review params={params} />
    </Suspense>
  );
}
