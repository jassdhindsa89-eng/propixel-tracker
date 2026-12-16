import { Suspense } from "react";
import { loadBusiness } from "@/lib/page-business";
import { PROVINCES } from "@/lib/business";
import { ClientForm } from "./client-form";
import { deleteClient } from "../invoices/actions";

async function Clients({ params }: { params: PageProps<"/app/b/[businessId]/clients">["params"] }) {
  const { businessId } = await params;
  const { supabase } = await loadBusiness(businessId);
  const [{ data: clients }, { data: used }] = await Promise.all([
    supabase.from("clients").select("id, name, email, address, province, notes").eq("business_id", businessId).order("name"),
    supabase.from("invoices").select("client_id").eq("business_id", businessId),
  ]);
  const count = new Map<string, number>();
  for (const u of used ?? []) count.set(u.client_id, (count.get(u.client_id) ?? 0) + 1);
  return (
    <main className="mx-auto w-full max-w-4xl space-y-6 p-6">
      <header>
        <h1 className="text-2xl font-semibold">Clients</h1>
        <p className="text-slate-600">The people and companies you invoice. Their province sets the sales tax on their invoices.</p>
      </header>
      <ClientForm businessId={businessId} client={null} provinces={PROVINCES} />
      <ul className="space-y-2">
        {(clients ?? []).map((c) => (
          <li key={c.id}>
            <details className="group rounded-xl border border-slate-200 bg-white">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 transition hover:bg-slate-50">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{c.name}</span>
                  <span className="block truncate text-sm text-slate-500">{[c.email, c.province].filter(Boolean).join(" · ") || "No details yet"}</span>
                </span>
                <span className="shrink-0 text-sm text-slate-500">{count.get(c.id) ?? 0} invoices <span className="ml-2 inline-block transition group-open:rotate-180">⌄</span></span>
              </summary>
              <div className="space-y-3 border-t border-slate-100 p-4">
                <ClientForm businessId={businessId} client={c} provinces={PROVINCES} />
                {!count.get(c.id) && (
                  <form action={deleteClient.bind(null, businessId, c.id)}><button className="text-sm text-red-700 hover:underline">Delete client</button></form>
                )}
              </div>
            </details>
          </li>
        ))}
        {clients?.length === 0 && <li className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-slate-500">No clients yet. Add your first one above.</li>}
      </ul>
    </main>
  );
}

export default function ClientsPage({ params }: PageProps<"/app/b/[businessId]/clients">) {
  return <Suspense fallback={<main className="mx-auto w-full max-w-4xl p-6 text-slate-600">Loading…</main>}><Clients params={params} /></Suspense>;
}
