import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { BUSINESS_KINDS, PROVINCES } from "@/lib/business";
import { NewBusinessForm } from "./new-business-form";

const label = (list: readonly (readonly [string, string])[], v: string) => list.find(([c]) => c === v)?.[1] ?? v;

async function Businesses() {
  const { supabase, email } = await requireUser();
  // RLS returns only businesses this user belongs to.
  const { data: businesses, error } = await supabase
    .from("businesses")
    .select("id, name, kind, province")
    .order("name");

  return (
    <main className="mx-auto w-full max-w-xl space-y-6 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Your businesses</h1>
        <form action="/auth/signout" method="post">
          <button className="text-sm text-slate-600" title={email}>Sign out</button>
        </form>
      </header>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">Could not load your businesses.</p>}
      <ul className="space-y-2">
        {(businesses ?? []).map((b) => (
          <li key={b.id}>
            <Link href={`/app/b/${b.id}/documents`} className="block rounded-xl border border-slate-200 bg-white p-4 hover:border-sky-600">
              <div className="font-semibold">{b.name}</div>
              <div className="text-sm text-slate-600">
                {label(BUSINESS_KINDS, b.kind)} · {label(PROVINCES, b.province)}
              </div>
            </Link>
          </li>
        ))}
        {businesses?.length === 0 && <li className="text-slate-600">No businesses yet. Add your first one below.</li>}
      </ul>
      <NewBusinessForm />
    </main>
  );
}

export default function AppHome() {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-xl p-6 text-slate-600">Loading…</main>}>
      <Businesses />
    </Suspense>
  );
}
