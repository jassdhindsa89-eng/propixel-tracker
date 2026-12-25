import { Suspense } from "react";
import { BuiltBy, Wordmark } from "@/components/brand";
import { PRODUCT_DESCRIPTION } from "@/lib/brand";
import { safeNext } from "@/lib/auth-rules";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

// Old /login?mode=signup links are redirected to /signup in next.config.ts.
async function Form({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const { next, reset } = await searchParams;
  return (
    <>
      {reset === "1" && (
        <p role="status" className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-800">
          Your password has been updated. Sign in with your new password.
        </p>
      )}
      <LoginForm next={safeNext(typeof next === "string" ? next : null)} />
    </>
  );
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col p-6 pt-16">
      <Wordmark heading size="lg" />
      <p className="mt-2 text-sm text-slate-600">{PRODUCT_DESCRIPTION}</p>
      <div className="mt-8">
        <Suspense fallback={<p className="text-slate-600">Loading…</p>}>
          <Form searchParams={searchParams} />
        </Suspense>
      </div>
      <BuiltBy className="mt-auto pt-10" />
    </main>
  );
}
