import { Suspense } from "react";
import { ProductAbout } from "@/components/brand";
import { loadBusiness } from "@/lib/page-business";
import { SettingsForm } from "./settings-form";

export const metadata = { title: "Business details" };

async function Settings({ params }: { params: PageProps<"/app/b/[businessId]/settings">["params"] }) {
  const { businessId } = await params;
  const { biz } = await loadBusiness(businessId, "id, name, province, address, email, phone, gst_number, pst_number, qst_number, payment_terms_days");
  const b = biz as Record<string, string | number | null>;
  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 p-6">
      <header>
        <h1 className="text-2xl font-semibold">Business details</h1>
        <p className="text-slate-600">Printed on your invoices. Your GST/HST number is required on invoices over $30 if you&apos;re registered.</p>
      </header>
      <a href={`/app/b/${businessId}/settings/design`} className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 transition hover:border-sky-300 hover:bg-sky-50">
        <span><span className="block font-semibold">Invoice design</span><span className="text-sm text-slate-600">Logo, colours, payment methods and notes. Upload your own template to fill it in.</span></span>
        <span className="text-sky-700" aria-hidden>→</span>
      </a>
      <SettingsForm businessId={businessId} values={Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v === null ? "" : String(v)]))} />
      <ProductAbout />
    </main>
  );
}

export default function SettingsPage({ params }: PageProps<"/app/b/[businessId]/settings">) {
  return <Suspense fallback={<main className="mx-auto w-full max-w-3xl p-6 text-slate-600">Loading…</main>}><Settings params={params} /></Suspense>;
}
