import "server-only";
import { createClient } from "@/lib/supabase/server";
import { canResetPassword } from "@/lib/password-reset";

/**
 * The Supabase client plus whether its session may set a new password.
 * Deliberately does not require aal2: recovery sessions are aal1, and MFA is
 * asked for again at the next sign-in.
 */
export async function resetSession() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return { supabase, allowed: false };
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const allowed = canResetPassword({ signedIn: true, currentLevel: aal?.currentLevel, amr: claims.amr });
  return { supabase, allowed };
}
