import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import type { ConfirmedDocument, Extraction } from "@/lib/documents";
import { UploadForm } from "./upload-form";
import { deleteDocument } from "./actions";

const STATUS: Record<string, [string, string]> = {
  uploaded: ["Uploading", "bg-slate-100 text-slate-700"],
  needs_review: ["Needs review", "bg-amber-100 text-amber-800"],
  confirmed: ["Saved", "bg-emerald-100 text-emerald-800"],
  failed: ["Failed", "bg-red-100 text-red-700"],
};

const money = (cents: number | null | undefined, currency = "CAD") =>
  cents === null || cents === undefined ? "" : new Intl.NumberFormat("en-CA", { style: "currency", currency }).format(cents / 100);

async function Documents({ params }: { params: PageProps<"/app/b/[businessId]/documents">["params"] }) {
  const { businessId } = await params;
  if (!z.uuid().safeParse(businessId).success) notFound();
  const { supabase } = await requireUser();

  const { data: business } = await supabase.from("businesses").select("id, name").eq("id", businessId).single();
  if (!business) notFound();
  const { data: docs } = await supabase
    .from("documents")
    .select("id, file_name, status, extracted, confirmed, error, created_at")
    .eq("business_id", businessId)
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <main className="mx-auto w-full max-w-2xl space-y-6 p-6">
      <header className="space-y-1">
        <Link href="/app" className="text-sm text-sky-700">← Your businesses</Link>
        <h1 className="text-xl font-semibold">{business.name}: documents</h1>
      </header>
      <UploadForm businessId={businessId} />
      <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
        {(docs ?? []).map((d) => {
          const c = d.confirmed as ConfirmedDocument | null;
          const x = d.extracted as Extraction | null;
          const [label, cls] = STATUS[d.status] ?? [d.status, ""];
          const vendor = c?.vendor || x?.vendor || d.file_name;
          const amount = c ? money(c.total_cents, c.currency) : x?.total != null ? money(Math.round(x.total * 100), x.currency || "CAD") : "";
          const date = c?.document_date || x?.document_date || d.created_at.slice(0, 10);
          const body = (
            <div className="flex items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <div className="truncate font-medium">{vendor}</div>
                <div className="text-sm text-slate-600">{date}{d.status === "failed" && d.error ? ` · ${d.error}` : ""}</div>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <span className="tabular-nums">{amount}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>{label}</span>
              </div>
            </div>
          );
          return (
            <li key={d.id}>
              {d.status === "needs_review" || d.status === "confirmed" ? (
                <Link href={`/app/b/${businessId}/documents/${d.id}`} className="block hover:bg-slate-50">{body}</Link>
              ) : (
                <div className="flex items-center">
                  <div className="min-w-0 flex-1">{body}</div>
                  {/* Unfinished or failed uploads can only be removed. */}
                  <form action={deleteDocument.bind(null, d.id)} className="pr-4">
                    <button className="text-sm text-red-700 hover:underline">Remove</button>
                  </form>
                </div>
              )}
            </li>
          );
        })}
        {docs?.length === 0 && <li className="p-4 text-slate-600">No documents yet.</li>}
      </ul>
    </main>
  );
}

export default function DocumentsPage({ params }: PageProps<"/app/b/[businessId]/documents">) {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-2xl p-6 text-slate-600">Loading…</main>}>
      <Documents params={params} />
    </Suspense>
  );
}
