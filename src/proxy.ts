import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { isAdminPath } from "@/lib/admin-rules";
import { requiredRedirect, type AuthState } from "@/lib/auth-rules";

/** Matches no route, so Next.js answers with the normal 404 page. */
const NO_SUCH_PAGE = "/no-such-page";

/**
 * Runs before every page: refreshes the Supabase session cookie and sends
 * visitors to sign-in or MFA when a page needs it. Pages re-check on the
 * server (lib/auth.ts), so this is a convenience layer, not the only guard.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [k, v] of Object.entries(headers ?? {})) response.headers.set(k, v);
      },
    },
  });

  const { data: claimsData } = await supabase.auth.getClaims();
  const signedIn = Boolean(claimsData?.claims?.sub);
  const state: AuthState = { signedIn, currentLevel: null, nextLevel: null };
  if (signedIn) {
    const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    state.currentLevel = (data?.currentLevel as AuthState["currentLevel"]) ?? null;
    state.nextLevel = (data?.nextLevel as AuthState["nextLevel"]) ?? null;
  }

  // Pages stream, so by the time one calls notFound() the status is already
  // 200. Checking here gives people who aren't admins a real 404, the same
  // one as any address that doesn't exist.
  if (isAdminPath(request.nextUrl.pathname)) {
    const isAdmin = signedIn && (await supabase.rpc("is_platform_admin")).data === true;
    if (!isAdmin) {
      const missing = NextResponse.rewrite(new URL(NO_SUCH_PAGE, request.url));
      for (const c of response.cookies.getAll()) missing.cookies.set(c);
      return missing;
    }
  }

  const target = requiredRedirect(request.nextUrl.pathname, state);
  if (target) {
    const redirect = NextResponse.redirect(new URL(target, request.url));
    for (const c of response.cookies.getAll()) redirect.cookies.set(c);
    return redirect;
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
