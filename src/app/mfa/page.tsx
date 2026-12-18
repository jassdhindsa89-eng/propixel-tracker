import { Suspense } from "react";
import { BuiltBy, Wordmark } from "@/components/brand";
import { safeNext } from "@/lib/auth-rules";
import { MfaForm } from "./mfa-form";

export const metadata = { title: "Two-step sign-in" };

async function Form({ searchParams }: { searchParams: PageProps<"/mfa">["searchParams"] }) {
  const { next } = await searchParams;
  return <MfaForm next={safeNext(typeof next === "string" ? next : null)} />;
}

export default function MfaPage({ searchParams }: PageProps<"/mfa">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col p-6 pt-16">
      <Wordmark href="/login" />
      <h1 className="mb-6 mt-8 text-2xl font-semibold">Two-step sign-in</h1>
      <Suspense fallback={<p className="text-slate-600">Loading…</p>}>
        <Form searchParams={searchParams} />
      </Suspense>
      <BuiltBy className="mt-auto pt-10" />
    </main>
  );
}
