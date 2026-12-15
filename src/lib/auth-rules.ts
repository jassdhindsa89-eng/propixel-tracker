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

/** Only allow same-site relative paths after sign-in (no open redirects). */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return PROTECTED_PREFIX;
  return next;
}
