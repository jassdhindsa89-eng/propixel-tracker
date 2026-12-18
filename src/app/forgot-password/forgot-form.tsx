"use client";
import Link from "next/link";
import { useActionState } from "react";
import { requestPasswordReset, type ForgotState } from "./actions";

export function ForgotForm() {
  const [state, action, pending] = useActionState<ForgotState, FormData>(requestPasswordReset, {});
  return (
    <form action={action} className="space-y-4">
      <p className="text-sm text-slate-600">Enter the email you sign in with and we&apos;ll send you a link to choose a new password.</p>
      <label className="block">
        <span className="text-sm text-slate-600">Email</span>
        <input name="email" type="email" autoComplete="email" maxLength={254} required className="mt-1 w-full rounded-lg border border-slate-300 p-3" />
      </label>
      {state.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
      {state.info && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{state.info}</p>}
      <button disabled={pending} className="w-full rounded-lg bg-sky-700 p-3 font-semibold text-white disabled:opacity-50">
        {pending ? "Sending…" : "Send reset link"}
      </button>
      <Link href="/login" className="block w-full text-center text-sm text-sky-700">
        Back to sign in
      </Link>
    </form>
  );
}
