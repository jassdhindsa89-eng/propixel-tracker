"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin";
import {
  AccountActionInput, AccountNoteInput, adminErrorMessage, ADMIN_PREFIX, SignupModeInput, STATUS_LABEL, type AccountStatus,
} from "@/lib/admin-rules";

export type AdminState = { error?: string; ok?: string };

/** Approve, decline, suspend or reactivate one account. */
export async function setAccountStatus(userId: string, _prev: AdminState, form: FormData): Promise<AdminState> {
  const { supabase } = await requireAdmin();
  const parsed = AccountActionInput.safeParse({ userId, action: form.get("action") });
  if (!parsed.success) return { error: adminErrorMessage(undefined) };
  const { data, error } = await supabase.rpc("admin_set_account_status", { p_user_id: parsed.data.userId, p_action: parsed.data.action });
  if (error) return { error: adminErrorMessage(error.code) };
  revalidatePath(ADMIN_PREFIX, "layout");
  return { ok: `Done. This account is now: ${STATUS_LABEL[data as AccountStatus].toLowerCase()}.` };
}

export async function saveAccountNote(userId: string, _prev: AdminState, form: FormData): Promise<AdminState> {
  const { supabase } = await requireAdmin();
  const parsed = AccountNoteInput.safeParse({ userId, note: String(form.get("note") ?? "") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the note." };
  const { error } = await supabase.rpc("admin_set_account_note", { p_user_id: parsed.data.userId, p_note: parsed.data.note });
  if (error) return { error: adminErrorMessage(error.code) };
  revalidatePath(ADMIN_PREFIX, "layout");
  return { ok: "Note saved." };
}

export async function saveSignupMode(_prev: AdminState, form: FormData): Promise<AdminState> {
  const { supabase } = await requireAdmin();
  const parsed = SignupModeInput.safeParse(form.get("mode"));
  if (!parsed.success) return { error: "Choose how sign-ups should work." };
  const { error } = await supabase.rpc("admin_set_signup_mode", { p_mode: parsed.data });
  if (error) return { error: adminErrorMessage(error.code) };
  revalidatePath(ADMIN_PREFIX, "layout");
  return { ok: "Saved." };
}
