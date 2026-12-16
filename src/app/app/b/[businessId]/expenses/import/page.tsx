import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { CATEGORIES } from "@/lib/documents";
import { ImportForm } from "./import-form";

async function Import({ params }: { params: PageProps<"/app/b/[businessId]/expenses/import">["params"] }) {
  const { businessId } = await params;
  if (!z.uuid().safeParse(businessId).success) notFound();
  const { supabase } = await requireUser();
  const { data: biz } = await supabase.from("businesses").select("id").eq("id", businessId).single();
  if (!biz) notFound();
  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 p-6">
      <header className="space-y-1">
        <Link href={`/app/b/${businessId}/expenses`} className="text-sm text-sky-700 hover:underline">← Expenses</Link>
        <h1 className="text-2xl font-semibold">Import expenses from a spreadsheet</h1>
        <p className="max-w-2xl text-slate-600">
          In Google Sheets: <b>File → Download → Comma-separated values (.csv)</b>. In Excel: <b>Save As → CSV</b>. The first row must
          be the column names. You&apos;ll see a preview and can fix categories before anything is saved. Importing the same sheet twice
          skips rows that are already there.
        </p>
      </header>
      <ImportForm businessId={businessId} categories={[...CATEGORIES]} />
    </main>
  );
}

export default function ImportPage({ params }: PageProps<"/app/b/[businessId]/expenses/import">) {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-6xl p-6 text-slate-600">Loading…</main>}>
      <Import params={params} />
    </Suspense>
  );
}
