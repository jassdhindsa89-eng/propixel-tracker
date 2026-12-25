"use server";
import { headers } from "next/headers";
import { passwordResetUrl, requestOrigin } from "@/lib/brand";
import { createClient } from "@/lib/supabase/server";
import { EmailSchema, resetRequestReply } from "@/lib/password-reset";

export type ForgotState = { error?: string; info?: string };

/**
 * Emails a reset link. The reply is always the same (even when rate
 * limited), so the form can't be used to find out which emails are
 * registered.
 */
export async function requestPasswordReset(_prev: ForgotState, form: FormData): Promise<ForgotState> {
  const parsed = EmailSchema.safeParse(form.get("email"));
  if (!parsed.success) return { error: "Enter a valid email address." };

  const h = await headers();
  const redirectTo = passwordResetUrl(requestOrigin((name) => h.get(name)));
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, { redirectTo });
  return resetRequestReply(error);
}
