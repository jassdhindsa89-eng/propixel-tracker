"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { signIn, signUp, type LoginState } from "./actions";

/** initialMode "up" opens on the create-account form (the landing page's "Get started"). */
export function LoginForm({ next, initialMode = "in" }: { next: string; initialMode?: "in" | "up" }) {
  const [mode, setMode] = useState<"in" | "up">(initialMode);
  const [state, action, pending] = useActionState<LoginState, FormData>(mode === "in" ? signIn : signUp, {});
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
          autoComplete={mode === "in" ? "current-password" : "new-password"}
          minLength={12}
          required
          className="mt-1 w-full rounded-lg border border-slate-300 p-3"
        />
      </label>
      {mode === "in" && (
        <p className="-mt-2 text-right">
          <Link href="/forgot-password" className="text-sm text-sky-700">
            Forgot password?
          </Link>
        </p>
      )}
      {state.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
      {state.info && <p className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{state.info}</p>}
      <button disabled={pending} className="w-full rounded-lg bg-sky-700 p-3 font-semibold text-white disabled:opacity-50">
        {mode === "in" ? "Sign in" : "Create account"}
      </button>
      <button type="button" onClick={() => setMode(mode === "in" ? "up" : "in")} className="w-full text-sm text-sky-700">
        {mode === "in" ? "New here? Create an account" : "Have an account? Sign in"}
      </button>
    </form>
  );
}
