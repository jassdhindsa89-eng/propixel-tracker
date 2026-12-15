import { Suspense } from "react";
import { safeNext } from "@/lib/auth-rules";
import { MfaForm } from "./mfa-form";

async function Form({ searchParams }: { searchParams: PageProps<"/mfa">["searchParams"] }) {
  const { next } = await searchParams;
  return <MfaForm next={safeNext(typeof next === "string" ? next : null)} />;
}

export default function MfaPage({ searchParams }: PageProps<"/mfa">) {
  return (
    <main className="mx-auto w-full max-w-sm p-6 pt-16">
      <h1 className="mb-6 text-2xl font-semibold">Two-step sign-in</h1>
      <Suspense fallback={<p className="text-slate-600">Loading…</p>}>
        <Form searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
