import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { NewBusinessForm } from "../new-business-form";

async function AddBusiness() {
  await requireUser();
  return (
    <main className="mx-auto w-full max-w-md space-y-6 p-6 pt-16">
      <header className="space-y-1">
        <Link href="/app" className="text-sm text-sky-700 hover:underline">← Back</Link>
        <h1 className="text-2xl font-semibold">Add a business</h1>
        <p className="text-slate-600">Each business keeps its own records. They never mix.</p>
      </header>
      <NewBusinessForm />
    </main>
  );
}

export default function NewBusinessPage() {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-md p-6 text-slate-600">Loading…</main>}>
      <AddBusiness />
    </Suspense>
  );
}
