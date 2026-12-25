/**
 * Where a signed-in (or signed-out) visitor must go, given their sign-in
 * state. Pure function so the rules are unit-tested (auth-rules.test.ts)
 * and shared by the proxy and the server-side page guard.
 *
 * MFA is required for everyone: no authenticator yet -> enrol one;
 * authenticator enrolled but not used this session -> verify it.
 */
export type AuthState = {
  signedIn: boolean;
  currentLevel: "aal1" | "aal2" | null;
  nextLevel: "aal1" | "aal2" | null;
};

export const PROTECTED_PREFIX = "/app";

export function requiredRedirect(path: string, s: AuthState): string | null {
  const isProtected = path === PROTECTED_PREFIX || path.startsWith(PROTECTED_PREFIX + "/");
  if (path === "/mfa") return s.signedIn ? null : "/login";
  if (!isProtected) return null;
  if (!s.signedIn) return "/login?next=" + encodeURIComponent(path);
  if (s.currentLevel !== "aal2") return "/mfa";
  return null;
}

const SAFE_BASE = "http://same.site";

/**
 * Only allow same-site relative paths after sign-in (no open redirects).
 * Rejects `//host`, `/\host`, absolute URLs, and control characters or
 * backslashes anywhere (browsers drop tabs and newlines, so `/\t/host` would
 * otherwise become `//host`).
 */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || /[\u0000-\u001f\u007f\\]/.test(next)) {
    return PROTECTED_PREFIX;
  }
  try {
    if (new URL(next, SAFE_BASE).origin !== SAFE_BASE) return PROTECTED_PREFIX;
  } catch {
    return PROTECTED_PREFIX;
  }
  return next;
}

export const RESET_PASSWORD_PATH = "/reset-password";

/** What arrived on /auth/confirm, reduced to what the redirect depends on. */
export type ConfirmOutcome = {
  /** Raw `next` query value from the email link. */
  next: string | null;
  /** Raw `type` query value (token_hash links). */
  type: string | null;
  /** True when Supabase accepted the code or token. */
  verified: boolean;
};

/**
 * Where /auth/confirm sends the browser. Password-recovery links go to
 * /reset-password, even when the link is expired, so the page can explain and
 * offer a new link. That page sends accounts with an authenticator to the
 * code step (/mfa?next=/reset-password) before the new-password form. Everything else keeps the sign-in -> MFA path.
 */
export function confirmRedirect({ next, type, verified }: ConfirmOutcome): string {
  const target = safeNext(next);
  const recovery = type === "recovery" || target === RESET_PASSWORD_PATH;
  if (recovery) return verified ? RESET_PASSWORD_PATH : RESET_PASSWORD_PATH + "?error=expired";
  if (!verified) return "/login";
  return "/mfa?next=" + encodeURIComponent(target);
}
