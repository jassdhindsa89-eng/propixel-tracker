import "server-only";
import { createClient } from "@/lib/supabase/server";
import { resetAccess, type ResetAccess } from "@/lib/password-reset";

/**
 * The Supabase client plus what this session may do on /reset-password.
 * A recovery session is aal1. That is enough only when the account has no
 * authenticator; otherwise the person enters their code first (aal2),
 * because Supabase refuses a password change from aal1 once MFA is on.
 */
export async function resetSession(): Promise<{ supabase: Awaited<ReturnType<typeof createClient>>; access: ResetAccess }> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return { supabase, access: "deny" };
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const access = resetAccess({ signedIn: true, currentLevel: aal?.currentLevel, nextLevel: aal?.nextLevel, amr: claims.amr });
  return { supabase, access };
}
