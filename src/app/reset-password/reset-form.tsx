"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { RESET_CODE_STEP_PATH } from "@/lib/password-reset";
import { updatePassword, type ResetState } from "./actions";

export function ResetForm() {
  const [state, action, pending] = useActionState<ResetState, FormData>(updatePassword, {});
  const [show, setShow] = useState(false);
  const type = show ? "text" : "password";
  return (
    <form action={action} className="space-y-4">
      <label className="block">
        <span className="text-sm text-slate-600">New password</span>
        <input
          name="password"
          type={type}
          autoComplete="new-password"
          minLength={12}
          maxLength={128}
          required
          aria-describedby="password-help"
          className="mt-1 w-full rounded-lg border border-slate-300 p-3"
        />
        <span id="password-help" className="mt-1 block text-xs text-slate-500">Use at least 12 characters.</span>
      </label>
      <label className="block">
        <span className="text-sm text-slate-600">Confirm password</span>
        <input
          name="confirm"
          type={type}
          autoComplete="new-password"
          minLength={12}
          maxLength={128}
          required
          className="mt-1 w-full rounded-lg border border-slate-300 p-3"
        />
      </label>
      <label className="flex items-center gap-2 text-sm text-slate-600">
        <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="size-4" />
        Show passwords
      </label>
      {state.error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {state.error}
          {state.needsCode && (
            <>
              {" "}
              <Link href={RESET_CODE_STEP_PATH} className="font-semibold underline">
                Enter your code
              </Link>
            </>
          )}
          {state.expired && (
            <>
              {" "}
              <Link href="/forgot-password" className="font-semibold underline">
                Request a new link
              </Link>
            </>
          )}
        </p>
      )}
      <button disabled={pending} className="w-full rounded-lg bg-sky-700 p-3 font-semibold text-white disabled:opacity-50">
        {pending ? "Updating…" : "Update password"}
      </button>
    </form>
  );
}
