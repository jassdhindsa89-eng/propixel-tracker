import { z } from "zod";

/** Same email rule as sign-in and sign-up. */
export const EmailSchema = z.string().trim().toLowerCase().email().max(254);

/** Password policy shared by sign-up and password reset. */
export const PasswordSchema = z.string().min(12, "Use at least 12 characters.").max(128, "Use 128 characters or fewer.");

export const NewPasswordSchema = z
  .object({ password: PasswordSchema, confirm: z.string().max(128) })
  .refine((v) => v.password === v.confirm, { message: "The passwords don't match.", path: ["confirm"] });

/** Shown for every accepted reset request, whether or not the account exists. */
export const RESET_SENT_MESSAGE =
  "If an account exists for that email, we've sent a password reset link. Check your inbox and spam folder.";
export const RATE_LIMITED_MESSAGE = "Too many requests. Please wait a few minutes and try again.";
export const RESET_LINK_INVALID_MESSAGE = "This reset link is invalid or has expired.";

/** The parts of a Supabase AuthError the reset flow looks at. */
export type AuthErrorLike = { status?: number; code?: string } | null | undefined;

const RATE_LIMIT_CODES = new Set(["over_email_send_rate_limit", "over_request_rate_limit"]);

export function isRateLimited(error: AuthErrorLike): boolean {
  return Boolean(error && (error.status === 429 || (error.code && RATE_LIMIT_CODES.has(error.code))));
}

/**
 * Reply to a "send reset link" request. Always the neutral message, even for
 * a rate limit, so replies never differ between emails. A failure is logged
 * server-side by its code only: never the email address.
 */
export function resetRequestReply(
  error: AuthErrorLike,
  log: (msg: string, code: string | number | undefined) => void = console.warn,
): { info: string } {
  if (error) log("password reset request failed", error.code ?? error.status);
  return { info: RESET_SENT_MESSAGE };
}

/** Shown when a reset needs the authenticator code before a new password. */
export const RESET_NEEDS_CODE_MESSAGE = "Enter the code from your authenticator app first, then choose your new password.";

/** Where the reset flow sends someone who still has to enter their authenticator code. */
export const RESET_CODE_STEP_PATH = "/mfa?next=" + encodeURIComponent("/reset-password");

const SESSION_GONE_CODES = new Set([
  "session_not_found",
  "session_expired",
  "bad_jwt",
  "refresh_token_not_found",
  "refresh_token_already_used",
  "reauthentication_needed",
  "reauthentication_not_valid",
  "user_not_found",
]);

/**
 * Friendly message for a failed updateUser({ password }). `expired` means a
 * new link is needed; `needsCode` means the session must pass MFA first.
 */
export function passwordUpdateError(error: NonNullable<AuthErrorLike>): { error: string; expired?: boolean; needsCode?: boolean } {
  // Supabase refuses a password change from an aal1 session once MFA is on.
  if (error.code === "insufficient_aal") return { error: RESET_NEEDS_CODE_MESSAGE, needsCode: true };
  if (error.code === "same_password") return { error: "Choose a password you haven't used here before." };
  if (error.code === "weak_password") {
    return { error: "That password is too weak or has appeared in a data breach. Choose a different one." };
  }
  if (isRateLimited(error)) return { error: RATE_LIMITED_MESSAGE };
  if ((error.code && SESSION_GONE_CODES.has(error.code)) || error.status === 401 || error.status === 403) {
    return { error: "Your reset session has expired. Request a new reset link.", expired: true };
  }
  return { error: "Could not update your password. Try again." };
}

type AmrClaim = ReadonlyArray<string | { method?: string }> | null | undefined;

export type ResetSessionState = {
  signedIn: boolean;
  currentLevel: string | null | undefined;
  nextLevel: string | null | undefined;
  amr: AmrClaim;
};

/** "allow": show the form. "code": ask for the authenticator code first. "deny": no valid reset session. */
export type ResetAccess = "allow" | "code" | "deny";

/**
 * What /reset-password may do for this session.
 * - aal2 (MFA passed this session): allow.
 * - Proved something other than the password (an email recovery link) and
 *   has no authenticator (nextLevel aal1): allow. That is the aal1 path.
 * - Same, but has a verified authenticator (nextLevel aal2): Supabase only
 *   changes the password from an aal2 session, so ask for the code first.
 * - Proved only the password: deny, so knowing the old password alone can't
 *   be used to change it here.
 */
export function resetAccess(s: ResetSessionState): ResetAccess {
  if (!s.signedIn) return "deny";
  if (s.currentLevel === "aal2") return "allow";
  const methods = (s.amr ?? []).map((e) => (typeof e === "string" ? e : e?.method ?? ""));
  const fromLink = methods.some((m) => m !== "" && m !== "password");
  if (!fromLink) return "deny";
  return s.nextLevel === "aal2" ? "code" : "allow";
}

/** Whether this session may set a new password now (see resetAccess). */
export function canResetPassword(s: ResetSessionState): boolean {
  return resetAccess(s) === "allow";
}
