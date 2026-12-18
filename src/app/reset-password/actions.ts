"use server";
import { redirect } from "next/navigation";
import { NewPasswordSchema, passwordUpdateError, RESET_LINK_INVALID_MESSAGE } from "@/lib/password-reset";
import { clearLockout } from "@/lib/login-security";
import { resetSession } from "./session";

export type ResetState = { error?: string; expired?: boolean };

/**
 * Sets the new password for the recovery session, then signs out everywhere
 * and sends the person to sign in again (with MFA) using the new password.
 */
export async function updatePassword(_prev: ResetState, form: FormData): Promise<ResetState> {
  const parsed = NewPasswordSchema.safeParse({ password: form.get("password"), confirm: form.get("confirm") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check your new password." };

  const { supabase, allowed } = await resetSession();
  if (!allowed) return { error: RESET_LINK_INVALID_MESSAGE, expired: true };

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return passwordUpdateError(error);

  // A new password ends any sign-in lockout on this email. This needs the
  // recovery session, so it runs before sign-out. Fails open (logs only).
  await clearLockout(supabase);
  await supabase.auth.signOut();
  redirect("/login?reset=1");
}
