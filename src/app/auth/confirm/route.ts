import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { confirmRedirect } from "@/lib/auth-rules";

const OTP_TYPES: EmailOtpType[] = ["signup", "email", "recovery", "invite", "email_change", "magiclink"];

/**
 * Landing page for links in Supabase emails. Accepts both link styles:
 * `?code=` (PKCE, the default for @supabase/ssr) and `?token_hash=&type=`
 * (custom email templates). Turns it into a session, then hands off to
 * confirmRedirect: /reset-password for recovery links, otherwise the MFA step.
 * `next` is only ever used after safeNext, so it can't leave this site.
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const rawType = url.searchParams.get("type");
  const type = OTP_TYPES.includes(rawType as EmailOtpType) ? (rawType as EmailOtpType) : null;
  // Supabase reports expired or used links as ?error=access_denied&error_code=otp_expired.
  const supabaseError = url.searchParams.get("error") ?? url.searchParams.get("error_code");

  let verified = false;
  if (!supabaseError) {
    const supabase = await createClient();
    if (code) {
      verified = !(await supabase.auth.exchangeCodeForSession(code)).error;
    } else if (tokenHash && type) {
      verified = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error;
    }
  }

  const to = confirmRedirect({ next: url.searchParams.get("next"), type, verified });
  return NextResponse.redirect(new URL(to, request.url), { status: 303 });
}
