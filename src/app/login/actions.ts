"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { authConfirmUrl, requestOrigin } from "@/lib/brand";
import { createClient } from "@/lib/supabase/server";
import { createAnonClient } from "@/lib/supabase/anon";
import { safeNext } from "@/lib/auth-rules";
import { EmailSchema, isRateLimited, PasswordSchema } from "@/lib/password-reset";
import {
  assessTravelRisk,
  checkLockout,
  clearLockout,
  clientIp,
  hashEmail,
  hashIp,
  IMPOSSIBLE_TRAVEL_MESSAGE,
  locationLabel,
  lockoutMessage,
  parseVercelGeo,
  previousLogin,
  recordFailedSignIn,
  recordLoginEvent,
  SIGN_IN_RATE_LIMITED_MESSAGE,
} from "@/lib/login-security";
import { sendSecurityAlert } from "@/lib/security-email";

const Credentials = z.object({ email: EmailSchema, password: PasswordSchema });

export type LoginState = { error?: string; info?: string };

export async function signIn(_prev: LoginState, form: FormData): Promise<LoginState> {
  const parsed = Credentials.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: "Enter your email and password." };

  const h = await headers();
  const header = (name: string) => h.get(name);
  const emailHash = hashEmail(parsed.data.email);
  const ipHash = hashIp(clientIp(header));

  // Locked (email, IP) pairs don't get to try a password at all.
  const anon = createAnonClient();
  const lock = await checkLockout(anon, emailHash, ipHash);
  if (lock.locked) return { error: lockoutMessage(lock.retryAfterSeconds) };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    // Supabase's own rate limit says nothing about the password, so it isn't counted.
    if (isRateLimited(error)) return { error: SIGN_IN_RATE_LIMITED_MESSAGE };
    await recordFailedSignIn(anon, emailHash, ipHash);
    // Same message for every failure, so the form doesn't reveal which emails exist.
    return { error: "Email or password is incorrect." };
  }

  await clearLockout(supabase);
  const blocked = await checkSignInLocation(supabase, {
    email: data.user?.email ?? parsed.data.email,
    ipHash,
    header,
  });
  if (blocked) return { error: IMPOSSIBLE_TRAVEL_MESSAGE };

  redirect("/mfa?next=" + encodeURIComponent(safeNext(form.get("next") as string | null)));
}

/**
 * Compares this sign-in's location with the user's last successful one and
 * logs it. Returns true when the sign-in was blocked (and signed out).
 * Lookups fail open: without geo headers or history the sign-in is allowed.
 */
async function checkSignInLocation(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ctx: { email: string; ipHash: string; header: (name: string) => string | null },
): Promise<boolean> {
  const current = parseVercelGeo(ctx.header);
  const userAgent = ctx.header("user-agent");
  // No country header: local development or not on Vercel. Log and move on.
  const previous = current ? await previousLogin(supabase) : null;
  const now = new Date();
  const risk = assessTravelRisk({ previous, current, now });
  await recordLoginEvent(supabase, { ipHash: ctx.ipHash, location: current, userAgent, ...risk });

  if (!current || risk.outcome === "allowed") return false;
  const where = locationLabel(current);
  const when = now.toUTCString();

  if (risk.outcome === "new_country") {
    after(() =>
      sendSecurityAlert({
        to: ctx.email,
        subject: `New sign-in to LedgerRoll from ${where}`,
        lines: [
          `Your LedgerRoll password was just used to sign in from ${where} (${when}). This is the first sign-in we've seen from this country.`,
          "If this was you, there's nothing to do.",
          "If it wasn't, reset your password now and check your two-factor authentication settings.",
        ],
      }),
    );
    return false;
  }

  // Impossible travel: end the session that was just created.
  try {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) console.error("Sign-out after blocked sign-in failed", error.code, error.message);
  } catch (err) {
    console.error("Sign-out after blocked sign-in failed", err);
  }
  const km = risk.distanceKm === null ? null : Math.round(risk.distanceKm);
  after(() =>
    sendSecurityAlert({
      to: ctx.email,
      subject: "LedgerRoll blocked a sign-in to your account",
      lines: [
        `We blocked a sign-in to your LedgerRoll account from ${where} (${when}).`,
        `It came${km === null ? "" : ` ${km.toLocaleString("en-CA")} km`} from your previous sign-in, sooner than anyone could travel that far.`,
        "If this was you (for example on a VPN), wait a while and try again.",
        "If it wasn't, someone knows your password: reset it now.",
      ],
    }),
  );
  return true;
}

export async function signUp(_prev: LoginState, form: FormData): Promise<LoginState> {
  const parsed = Credentials.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check your email and password." };
  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    ...parsed.data,
    options: { emailRedirectTo: await confirmUrl() },
  });
  if (error) return { error: "Could not create the account. Try again later." };
  return { info: "Check your email to confirm your account, then sign in." };
}

/**
 * Where the confirmation email should land: this site's /auth/confirm.
 * Supabase only honours it when the origin is an allowed Redirect URL.
 * ledgerroll.com and propixel-tracker.vercel.app are both allowed.
 */
async function confirmUrl(): Promise<string | undefined> {
  const h = await headers();
  return authConfirmUrl(requestOrigin((name) => h.get(name)));
}
