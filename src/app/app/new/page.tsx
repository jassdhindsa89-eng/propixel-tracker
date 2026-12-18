import { Suspense } from "react";
import Link from "next/link";
import { BuiltBy, Wordmark } from "@/components/brand";
import { requireUser } from "@/lib/auth";
import { NewBusinessForm } from "../new-business-form";

export const metadata = { title: "Add a business" };

async function AddBusiness() {
  await requireUser();
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col space-y-6 p-6 pt-16">
      <Wordmark href="/app" />
      <header className="space-y-1">
        <Link href="/app" className="text-sm text-sky-700 hover:underline">← Back</Link>
        <h1 className="text-2xl font-semibold">Add a business</h1>
        <p className="text-slate-600">Each business keeps its own records. They never mix.</p>
      </header>
      <NewBusinessForm />
      <BuiltBy className="mt-auto pt-10" />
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
