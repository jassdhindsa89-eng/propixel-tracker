/** User-facing product identity. Internal package and env names stay as they are. */
export const PRODUCT_NAME = "LedgerRoll";
export const PRODUCT_URL = "https://ledgerroll.com";
export const PRODUCT_DESCRIPTION =
  "Bookkeeping, invoicing, GST/PST, and expenses for Canadian small businesses.";

export const BUILDER_NAME = "Pro Pixel IT";
export const BUILDER_URL = "https://propixelit.ca";

/**
 * Sites that may receive Supabase confirmation links. The person signs up on
 * whichever host they opened, and that host must stay on this list.
 */
export const AUTH_SITE_ORIGINS = [
  "https://ledgerroll.com",
  "https://www.ledgerroll.com",
  "https://propixel-tracker.vercel.app",
] as const;

const LOCAL_ORIGIN = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/;
/** Preview deployments of this Vercel project, besides the production alias. */
const PREVIEW_ORIGIN = /^https:\/\/propixel-tracker-[a-z0-9-]+\.vercel\.app$/;

/**
 * Confirmation URL for an allowed site, or nothing when the origin is not one
 * of ours. `next` is where /auth/confirm should send the browser afterwards;
 * the route re-checks it with safeNext, so this only carries it.
 */
export function authConfirmUrl(origin: string | null | undefined, next?: string): string | undefined {
  if (!origin) return undefined;
  const allowed =
    (AUTH_SITE_ORIGINS as readonly string[]).includes(origin) ||
    LOCAL_ORIGIN.test(origin) ||
    PREVIEW_ORIGIN.test(origin);
  if (!allowed) return undefined;
  const base = `${origin}/auth/confirm`;
  return next ? `${base}?next=${encodeURIComponent(next)}` : base;
}

/**
 * Where a password-reset email should land: /auth/confirm on the site the
 * person is using, then /reset-password. Falls back to the production site
 * so the link never lands on an unhandled page.
 */
export function passwordResetUrl(origin: string | null | undefined): string {
  const next = "/reset-password";
  return authConfirmUrl(origin, next) ?? `${PRODUCT_URL}/auth/confirm?next=${encodeURIComponent(next)}`;
}

/**
 * The site the browser is on. Origin wins; otherwise the forwarded host, so a
 * request that omits Origin still stays on ledgerroll.com or the Vercel alias.
 */
export function requestOrigin(header: (name: string) => string | null): string | null {
  const origin = header("origin");
  if (origin) return origin;
  const host = (header("x-forwarded-host") ?? header("host") ?? "").split(",")[0]?.trim();
  if (!host || host.includes("/")) return null;
  const forwarded = header("x-forwarded-proto")?.split(",")[0]?.trim();
  const proto = forwarded || (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
  if (proto !== "http" && proto !== "https") return null;
  return `${proto}://${host}`;
}

/** Quiet product line on invoice emails. The business stays the sender. */
export function sentWithProduct(): { text: string; html: string } {
  return {
    text: `Sent with ${PRODUCT_NAME} (${PRODUCT_URL})`,
    html:
      `<p style="margin-top:28px;font-size:12px;line-height:1.4;color:#64748b">Sent with ` +
      `<a href="${PRODUCT_URL}" style="color:#0369a1;text-decoration:none">${PRODUCT_NAME}</a></p>`,
  };
}
