"use client";
import { useActionState } from "react";
import { SIGNUP_MODE_LABEL, SIGNUP_MODES, type SignupMode } from "@/lib/admin-rules";
import { saveSignupMode, type AdminState } from "../actions";

const ABOUT: Record<SignupMode, string> = {
  open: "Anyone can sign up and start right away. Accounts already waiting keep waiting until you approve them.",
  approval: "New people can sign in and set up two-step, then wait until you approve them. Nobody who already has access is affected.",
};

export function SignupModeForm({ mode }: { mode: SignupMode }) {
  const [state, submit, pending] = useActionState<AdminState, FormData>(saveSignupMode, {});
  return (
    <form action={submit} className="space-y-4">
      <fieldset className="space-y-3">
        <legend className="sr-only">New sign-ups</legend>
        {SIGNUP_MODES.map((m) => (
          <label key={m} className="flex cursor-pointer gap-3 rounded-lg border border-slate-200 p-3 transition hover:border-sky-300 has-checked:border-sky-600 has-checked:bg-sky-50">
            <input type="radio" name="mode" value={m} defaultChecked={m === mode} className="mt-1 size-4 shrink-0 accent-sky-700" />
            <span><span className="block font-medium">{SIGNUP_MODE_LABEL[m]}</span><span className="text-sm text-slate-600">{ABOUT[m]}</span></span>
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={pending} className="rounded-lg bg-sky-700 px-4 py-2.5 font-semibold text-white transition hover:bg-sky-800 disabled:opacity-50">{pending ? "Saving…" : "Save"}</button>
        {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
        {state.ok && !pending && <p role="status" className="text-sm text-emerald-700">{state.ok}</p>}
      </div>
    </form>
  );
}
