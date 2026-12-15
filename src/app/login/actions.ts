"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/auth-rules";

const Credentials = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(12, "Use at least 12 characters.").max(128),
});

export type LoginState = { error?: string; info?: string };

export async function signIn(_prev: LoginState, form: FormData): Promise<LoginState> {
  const parsed = Credentials.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: "Enter your email and password." };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  // Same message for every failure, so the form doesn't reveal which emails exist.
  if (error) return { error: "Email or password is incorrect." };
  redirect("/mfa?next=" + encodeURIComponent(safeNext(form.get("next") as string | null)));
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
 * Supabase only honours it if it matches an allowed Redirect URL.
 */
async function confirmUrl(): Promise<string | undefined> {
  const origin = (await headers()).get("origin");
  if (!origin || !/^https:\/\/[^/]+$|^http:\/\/localhost(:\d+)?$/.test(origin)) return undefined;
  return origin + "/auth/confirm";
}
