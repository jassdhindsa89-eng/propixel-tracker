import Link from "next/link";
import { Suspense } from "react";
import { ProductAbout } from "@/components/brand";
import { loadBusiness } from "@/lib/page-business";
import { DesignForm } from "./design-form";

export const metadata = { title: "Invoice design" };

const COLUMNS = "id, name, province, legal_name, website, registration_note, tagline, brand_color, accent_color, logo_data_url, payment_methods, invoice_footer, invoice_notes";

async function Design({ params }: { params: PageProps<"/app/b/[businessId]/settings/design">["params"] }) {
  const { businessId } = await params;
  const { biz } = await loadBusiness(businessId, COLUMNS);
  const values = Object.fromEntries(Object.entries(biz).map(([k, v]) => [k, typeof v === "string" ? v : ""]));
  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 p-6">
      <header className="space-y-1">
        <Link href={`/app/b/${businessId}/settings`} className="text-sm text-sky-700 hover:underline">← Business details</Link>
        <h1 className="text-2xl font-semibold">Invoice design</h1>
        <p className="text-slate-600">Every invoice you download or email uses this design. Your address, phone, email and GST/HST number come from Business details.</p>
      </header>
      <DesignForm businessId={businessId} values={values} />
      <ProductAbout />
    </main>
  );
}

export default function DesignPage({ params }: PageProps<"/app/b/[businessId]/settings/design">) {
  return <Suspense fallback={<main className="mx-auto w-full max-w-3xl p-6 text-slate-600">Loading…</main>}><Design params={params} /></Suspense>;
}
