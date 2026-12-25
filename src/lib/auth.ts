import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/**
 * Who is asking. Verifies the session with Supabase (getClaims checks the JWT
 * signature). Layouts and pages both ask, so the answer is kept for one render.
 */
const readSession = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return null;
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return {
    twoStep: aal?.currentLevel === "aal2",
    session: { supabase, userId, email: (data?.claims?.email as string | undefined) ?? "" },
  };
});

/**
 * A signed-in person whose session passed two-step sign-in (aal2). Says
 * nothing about approval, so pages under /app use requireUser() instead.
 * `next` is the page to come back to after signing in, a fixed path in this app.
 */
export async function requireSession({ next }: { next?: string } = {}) {
  const found = await readSession();
  const back = next ? "?next=" + encodeURIComponent(next) : "";
  if (!found) redirect("/login" + back);
  if (!found.twoStep) redirect("/mfa" + back);
  return found.session;
}

/** The signed-in person's account status, or null when it can't be read. */
export const accountStatus = cache(async (): Promise<string | null> => {
  const { supabase } = await requireSession();
  const { data, error } = await supabase.rpc("my_account_status");
  if (error) console.error("Could not read the account status", error.code);
  return error ? null : (data as string);
});

/**
 * Server-side guard for every page under /app: signed in, two-step done, and
 * the account is approved. If the status can't be read the page carries on,
 * because the database itself refuses business data to anyone who isn't
 * approved (public.is_member); the page then simply has nothing to show.
 */
export async function requireUser() {
  const session = await requireSession();
  const status = await accountStatus();
  if (status !== null && status !== "approved") redirect("/account-status");
  return session;
}
