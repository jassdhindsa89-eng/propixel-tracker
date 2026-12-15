import { Suspense } from "react";
import { safeNext } from "@/lib/auth-rules";
import { LoginForm } from "./login-form";

async function Form({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const { next } = await searchParams;
  return <LoginForm next={safeNext(typeof next === "string" ? next : null)} />;
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="mx-auto w-full max-w-sm p-6 pt-16">
      <h1 className="mb-6 text-2xl font-semibold">Pro Pixel Tracker</h1>
      <Suspense fallback={<p className="text-slate-600">Loading…</p>}>
        <Form searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
