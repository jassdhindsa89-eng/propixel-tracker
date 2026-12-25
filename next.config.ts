import type { NextConfig } from "next";

/**
 * Old bookmarks of /login?mode=signup open the dedicated create-account page.
 * Next.js passes the request's query through to the destination, so `next`
 * survives (as does the now-unused `mode`, which /signup ignores). /signup only
 * uses `next` after safeNext, so an unsafe value is dropped there.
 */
export const SIGN_UP_REDIRECTS = [
  {
    source: "/login",
    has: [{ type: "query" as const, key: "mode", value: "signup" }],
    destination: "/signup",
    permanent: false,
  },
];

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  async redirects() {
    return SIGN_UP_REDIRECTS;
  },
  async rewrites() {
    return [{ source: "/favicon.ico", destination: "/icon" }];
  },
  experimental: {
    // Invoice templates are read through a Server Action (up to 3 MB; Vercel allows 4.5 MB).
    serverActions: { bodySizeLimit: "4mb" },
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
