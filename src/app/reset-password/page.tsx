import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { BuiltBy, Wordmark } from "@/components/brand";
import { RESET_CODE_STEP_PATH, RESET_LINK_INVALID_MESSAGE } from "@/lib/password-reset";
import { ResetForm } from "./reset-form";
import { resetSession } from "./session";

export const metadata = { title: "Choose a new password" };

/**
 * Shows the form only for a valid recovery session. An account with an
 * authenticator goes to the code step first; otherwise explains and offers a
 * new link.
 */
async function Gate({ searchParams }: { searchParams: PageProps<"/reset-password">["searchParams"] }) {
  const { error } = await searchParams;
  const { access } = await resetSession();
  if (!error && access === "code") redirect(RESET_CODE_STEP_PATH);
  if (error || access !== "allow") {
    return (
      <div className="space-y-4">
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{RESET_LINK_INVALID_MESSAGE}</p>
        <Link href="/forgot-password" className="block w-full rounded-lg bg-sky-700 p-3 text-center font-semibold text-white">
          Request a new reset link
        </Link>
        <Link href="/login" className="block w-full text-center text-sm text-sky-700">
          Back to sign in
        </Link>
      </div>
    );
  }
  return <ResetForm />;
}

export default function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col p-6 pt-16">
      <Wordmark href="/login" />
      <h1 className="mb-6 mt-8 text-2xl font-semibold">Choose a new password</h1>
      <Suspense fallback={<p className="text-slate-600">Loading…</p>}>
        <Gate searchParams={searchParams} />
      </Suspense>
      <BuiltBy className="mt-auto pt-10" />
    </main>
  );
}
