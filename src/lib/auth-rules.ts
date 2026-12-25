import { ADMIN_PREFIX, isAdminPath } from "@/lib/admin-rules";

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

/** The create-account page. Old /login?mode=signup links redirect here (next.config.ts). */
export const SIGN_UP_PATH = "/signup";
export const SIGN_IN_PATH = "/login";

/**
 * Link to /login or /signup that carries `next` along, but only when it is a
 * safe same-site path other than the default, so links stay short and clean.
 */
export function authPageHref(path: typeof SIGN_IN_PATH | typeof SIGN_UP_PATH, next: string | string[] | null | undefined): string {
  const target = safeNext(typeof next === "string" ? next : null);
  return target === PROTECTED_PREFIX ? path : `${path}?next=${encodeURIComponent(target)}`;
}

/**
 * `search` is the address's query string. It is kept for /admin only, so a
 * filtered list comes back filtered. Whether someone signed in is an admin is
 * not decided here: the proxy and requireAdmin() ask the database.
 */
export function requiredRedirect(path: string, s: AuthState, search = ""): string | null {
  if (isAdminPath(path)) {
    const next = encodeURIComponent(safeNext(path + search, ADMIN_PREFIX));
    if (!s.signedIn) return "/login?next=" + next;
    return s.currentLevel === "aal2" ? null : "/mfa?next=" + next;
  }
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
 * otherwise become `//host`). Anything else becomes `fallback`.
 */
export function safeNext(next: string | null | undefined, fallback = PROTECTED_PREFIX): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || /[\u0000-\u001f\u007f\\]/.test(next)) {
    return fallback;
  }
  try {
    if (new URL(next, SAFE_BASE).origin !== SAFE_BASE) return fallback;
  } catch {
    return fallback;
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
