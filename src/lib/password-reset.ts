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
 * Reply to a "send reset link" request. Only a rate limit is reported;
 * every other outcome gets the neutral message so the form never reveals
 * which emails have accounts.
 */
export function resetRequestReply(error: AuthErrorLike): { error?: string; info?: string } {
  return isRateLimited(error) ? { error: RATE_LIMITED_MESSAGE } : { info: RESET_SENT_MESSAGE };
}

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

/** Friendly message for a failed updateUser({ password }). `expired` means a new link is needed. */
export function passwordUpdateError(error: NonNullable<AuthErrorLike>): { error: string; expired?: boolean } {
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

/**
 * Whether this session may set a new password on /reset-password.
 * A recovery (email link) session is aal1, which is enough. A session that
 * only proved the password and has not passed MFA is refused, so knowing the
 * old password alone can't be used to change it here.
 */
export function canResetPassword(s: { signedIn: boolean; currentLevel: string | null | undefined; amr: AmrClaim }): boolean {
  if (!s.signedIn) return false;
  if (s.currentLevel === "aal2") return true;
  const methods = (s.amr ?? []).map((e) => (typeof e === "string" ? e : e?.method ?? ""));
  return methods.some((m) => m !== "" && m !== "password");
}
