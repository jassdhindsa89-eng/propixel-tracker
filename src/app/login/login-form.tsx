"use client";
import Link from "next/link";
import { useActionState } from "react";
import { authPageHref, SIGN_UP_PATH } from "@/lib/auth-rules";
import { signIn, type LoginState } from "./actions";

/** Sign-in form. Creating an account has its own page at /signup. */
export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(signIn, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <label className="block">
        <span className="text-sm text-slate-600">Email</span>
        <input name="email" type="email" autoComplete="email" required className="mt-1 w-full rounded-lg border border-slate-300 p-3" />
      </label>
      <label className="block">
        <span className="text-sm text-slate-600">Password</span>
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          minLength={12}
          required
          className="mt-1 w-full rounded-lg border border-slate-300 p-3"
        />
      </label>
      <p className="-mt-2 text-right">
        <Link href="/forgot-password" className="text-sm text-sky-700">
          Forgot password?
        </Link>
      </p>
      {state.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
      {state.info && <p className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{state.info}</p>}
      <button disabled={pending} className="w-full rounded-lg bg-sky-700 p-3 font-semibold text-white disabled:opacity-50">
        Sign in
      </button>
      <p className="text-center">
        <Link href={authPageHref(SIGN_UP_PATH, next)} className="text-sm text-sky-700">
          New here? Create an account
        </Link>
      </p>
    </form>
  );
}
