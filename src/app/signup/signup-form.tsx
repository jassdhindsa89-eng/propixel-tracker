"use client";
import Link from "next/link";
import { useActionState, useId, useRef, useState, type FormEvent } from "react";
import { CheckIcon } from "@/components/icons";
import { signUp, type LoginState } from "@/app/login/actions";

/** Same limits as PasswordSchema in src/lib/password-reset.ts, which signUp enforces on the server. */
export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;

export const MISMATCH_MESSAGE = "The passwords don't match.";

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700";
const inputBase =
  "mt-1 block w-full rounded-lg border bg-white px-3 py-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-sky-700 focus:outline-2 focus:outline-offset-0 focus:outline-sky-700";

/**
 * Create-account form. The server action (signUp) checks the email and password;
 * the confirm field is only checked here, in the browser, and is never sent.
 */
export function SignupForm({ signInHref = "/login" }: { signInHref?: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(signUp, {});
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [confirmTouched, setConfirmTouched] = useState(false);
  const confirmRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const ids = {
    email: `${id}-email`,
    password: `${id}-password`,
    passwordHint: `${id}-password-hint`,
    confirm: `${id}-confirm`,
    confirmError: `${id}-confirm-error`,
    error: `${id}-error`,
  };

  const mismatch = confirm !== "" && confirm !== password;
  const showMismatch = confirmTouched && mismatch;
  const longEnough = password.length >= PASSWORD_MIN;

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    if (password !== confirm) {
      e.preventDefault();
      setConfirmTouched(true);
      confirmRef.current?.focus();
    }
  }

  if (state.info) {
    return (
      <div role="status" className="rounded-xl border border-green-200 bg-green-50 p-5 text-green-900">
        <p className="flex items-center gap-2 font-semibold">
          <CheckIcon className="shrink-0 text-green-700" />
          Account created
        </p>
        <p className="mt-2 text-sm">{state.info}</p>
        <p className="mt-2 text-sm">
          We sent the link to <span className="break-all font-medium">{email}</span>. If it isn&rsquo;t there in a few
          minutes, check your spam folder.
        </p>
        <Link
          href={signInHref}
          className={`mt-4 inline-flex min-h-11 items-center justify-center rounded-lg bg-sky-700 px-5 font-medium text-white hover:bg-sky-800 ${focusRing}`}
        >
          Go to sign in
        </Link>
      </div>
    );
  }

  return (
    <form action={action} onSubmit={onSubmit} className="space-y-5" aria-describedby={state.error ? ids.error : undefined}>
      <div>
        <label htmlFor={ids.email} className="text-sm font-medium text-slate-700">Email</label>
        <input
          id={ids.email}
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={254}
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={`${inputBase} border-slate-300`}
        />
      </div>

      <div>
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor={ids.password} className="text-sm font-medium text-slate-700">Password</label>
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            aria-pressed={show}
            aria-controls={`${ids.password} ${ids.confirm}`}
            className={`rounded px-1 text-sm font-medium text-sky-700 hover:text-sky-900 ${focusRing}`}
          >
            {show ? "Hide passwords" : "Show passwords"}
          </button>
        </div>
        <input
          id={ids.password}
          name="password"
          type={show ? "text" : "password"}
          autoComplete="new-password"
          minLength={PASSWORD_MIN}
          maxLength={PASSWORD_MAX}
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-describedby={ids.passwordHint}
          className={`${inputBase} border-slate-300`}
        />
        <p id={ids.passwordHint} className={`mt-1.5 flex items-center gap-1.5 text-sm ${longEnough ? "text-green-800" : "text-slate-600"}`}>
          {longEnough && <CheckIcon width={16} height={16} className="shrink-0" />}
          At least {PASSWORD_MIN} characters. A short phrase of a few words works well.
        </p>
      </div>

      <div>
        <label htmlFor={ids.confirm} className="text-sm font-medium text-slate-700">Confirm password</label>
        <input
          ref={confirmRef}
          id={ids.confirm}
          type={show ? "text" : "password"}
          autoComplete="new-password"
          maxLength={PASSWORD_MAX}
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          onBlur={() => setConfirmTouched(true)}
          aria-invalid={showMismatch}
          aria-describedby={showMismatch ? ids.confirmError : undefined}
          className={`${inputBase} ${showMismatch ? "border-red-600" : "border-slate-300"}`}
        />
        <p id={ids.confirmError} aria-live="polite" className="mt-1.5 min-h-5 text-sm font-medium text-red-700">
          {showMismatch ? MISMATCH_MESSAGE : ""}
        </p>
      </div>

      {state.error && (
        <p id={ids.error} role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {state.error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className={`inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-sky-700 px-5 font-semibold text-white hover:bg-sky-800 disabled:cursor-wait disabled:opacity-60 ${focusRing}`}
      >
        {pending ? "Creating account…" : "Create account"}
      </button>

      <p className="text-center text-sm text-slate-600">
        Already have an account?{" "}
        <Link href={signInHref} className={`rounded font-medium text-sky-700 underline-offset-2 hover:underline ${focusRing}`}>
          Sign in
        </Link>
      </p>
    </form>
  );
}
