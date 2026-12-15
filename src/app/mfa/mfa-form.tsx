"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Step =
  | { kind: "loading" }
  | { kind: "enrol"; factorId: string; qr: string; secret: string }
  | { kind: "verify"; factorId: string }
  | { kind: "error"; message: string };

/** Enrol an authenticator app the first time, then ask for a code on every sign-in. */
export function MfaForm({ next }: { next: string }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ kind: "loading" });
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) return setStep({ kind: "error", message: "Could not load your sign-in settings." });
      const verified = data.totp.find((f) => f.status === "verified");
      if (verified) return setStep({ kind: "verify", factorId: verified.id });
      // Clear half-finished enrolments so a retry starts clean.
      for (const f of data.all.filter((f) => f.factor_type === "totp" && f.status !== "verified")) {
        await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const enrol = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Authenticator app" });
      if (enrol.error) return setStep({ kind: "error", message: "Could not start authenticator set-up." });
      setStep({ kind: "enrol", factorId: enrol.data.id, qr: enrol.data.totp.qr_code, secret: enrol.data.totp.secret });
    })();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (step.kind !== "enrol" && step.kind !== "verify") return;
    setBusy(true);
    setError("");
    const supabase = createClient();
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: step.factorId, code: code.trim() });
    setBusy(false);
    if (error) return setError("That code didn't work. Check your authenticator app and try again.");
    router.replace(next);
    router.refresh();
  }

  if (step.kind === "loading") return <p className="text-slate-600">Loading…</p>;
  if (step.kind === "error") return <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">{step.message}</p>;

  return (
    <form onSubmit={submit} className="space-y-4">
      {step.kind === "enrol" ? (
        <>
          <p>Scan this code with an authenticator app (Microsoft Authenticator, Google Authenticator, 1Password…).</p>
          {/* eslint-disable-next-line @next/next/no-img-element -- QR is an inline SVG data URL */}
          <img src={step.qr} alt="Authenticator QR code" className="mx-auto h-48 w-48 bg-white p-2" />
          <p className="break-all text-xs text-slate-500">Or enter this key: {step.secret}</p>
        </>
      ) : (
        <p>Enter the 6-digit code from your authenticator app.</p>
      )}
      <input
        value={code}
        onChange={(e) => setCode(e.target.value)}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        required
        className="w-full rounded-lg border border-slate-300 p-3 text-center text-2xl tracking-widest"
      />
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <button disabled={busy} className="w-full rounded-lg bg-sky-700 p-3 font-semibold text-white disabled:opacity-50">
        Verify
      </button>
    </form>
  );
}
