import { Suspense } from "react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import type { ConfirmedDocument, Extraction } from "@/lib/documents";
import { money } from "@/lib/format";
import { UploadForm } from "./upload-form";
import { DocumentList, type Row } from "./document-list";

type Props = PageProps<"/app/b/[businessId]/documents">;

async function Documents({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { businessId } = await params;
  const { status } = await searchParams;
  if (!z.uuid().safeParse(businessId).success) notFound();
  const { supabase } = await requireUser();

  const { data: business } = await supabase.from("businesses").select("id, name").eq("id", businessId).single();
  if (!business) notFound();
  const { data: docs } = await supabase
    .from("documents")
    .select("id, file_name, status, extracted, confirmed, error, created_at")
    .eq("business_id", businessId)
    .order("created_at", { ascending: false })
    .limit(500);

  const rows: Row[] = (docs ?? []).map((d) => {
    const c = d.confirmed as ConfirmedDocument | null;
    const x = d.extracted as Extraction | null;
    return {
      id: d.id,
      vendor: c?.vendor || x?.vendor || d.file_name,
      date: c?.document_date || x?.document_date || d.created_at.slice(0, 10),
      amount: c ? money(c.total_cents, c.currency) : x?.total != null ? money(Math.round(x.total * 100), x.currency || "CAD") : "",
      status: d.status,
      error: d.error,
      category: c?.category || x?.category || "",
    };
  });

  return (
    <main className="mx-auto w-full max-w-4xl space-y-6 p-6">
      <header>
        <h1 className="text-2xl font-semibold">Documents</h1>
        <p className="text-slate-600">Receipts, bills and invoices for {business.name}.</p>
      </header>
      <UploadForm businessId={businessId} />
      <DocumentList businessId={businessId} rows={rows} initial={typeof status === "string" ? status : "all"} />
    </main>
  );
}

export default function DocumentsPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-4xl p-6"><div className="h-8 w-40 animate-pulse rounded bg-slate-200" /></main>}>
      <Documents params={params} searchParams={searchParams} />
    </Suspense>
  );
}
