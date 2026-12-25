import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ sub: null as string | null, level: "aal1", admin: false, rpc: vi.fn() }));
vi.mock("@supabase/ssr", () => ({
  createServerClient: (_url: string, _key: string, { cookies }: { cookies: { setAll: (c: unknown[], h: object) => void } }) => ({
    auth: {
      getClaims: async () => {
        cookies.setAll([{ name: "sb-refreshed", value: "1", options: {} }], {});
        return { data: auth.sub ? { claims: { sub: auth.sub } } : null };
      },
      mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: auth.level, nextLevel: "aal2" } }) },
    },
    rpc: auth.rpc,
  }),
}));

import { proxy } from "./proxy";

const visit = async (path: string) => {
  const res = await proxy(new NextRequest(new URL(path, "https://ledgerroll.com")));
  return {
    status: res.status,
    location: res.headers.get("location"),
    rewrite: res.headers.get("x-middleware-rewrite"),
    refreshed: res.cookies.get("sb-refreshed")?.value,
  };
};

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  Object.assign(auth, { sub: null, level: "aal1", admin: false });
  auth.rpc.mockReset().mockImplementation(async () => ({ data: auth.admin }));
});

describe("proxy on /admin", () => {
  it("sends signed-out visitors to /login with the page they asked for", async () => {
    expect(await visit("/admin/accounts?filter=pending")).toMatchObject({
      status: 307,
      location: "https://ledgerroll.com/login?next=%2Fadmin%2Faccounts%3Ffilter%3Dpending",
      refreshed: "1",
    });
    expect(auth.rpc).not.toHaveBeenCalled();
  });

  it("sends someone without two-step to /mfa, admin or not", async () => {
    auth.sub = "user";
    for (auth.admin of [false, true]) {
      expect(await visit("/admin/health")).toMatchObject({
        status: 307,
        location: "https://ledgerroll.com/mfa?next=%2Fadmin%2Fhealth",
      });
    }
    expect(auth.rpc).not.toHaveBeenCalled();
  });

  it("answers with the 404 page for anyone fully signed in who isn't an admin", async () => {
    Object.assign(auth, { sub: "user", level: "aal2" });
    for (const path of ["/admin", "/admin/accounts", "/admin/nope"]) {
      expect(await visit(path)).toMatchObject({ location: null, rewrite: "https://ledgerroll.com/no-such-page", refreshed: "1" });
    }
  });

  it("treats a failed admin check as not an admin", async () => {
    Object.assign(auth, { sub: "user", level: "aal2" });
    auth.rpc.mockResolvedValue({ data: null, error: { code: "XX000" } });
    expect((await visit("/admin")).rewrite).toBe("https://ledgerroll.com/no-such-page");
  });

  it("lets an admin with two-step through", async () => {
    Object.assign(auth, { sub: "user", level: "aal2", admin: true });
    expect(await visit("/admin/accounts")).toMatchObject({ status: 200, location: null, rewrite: null });
  });
});

describe("proxy elsewhere", () => {
  it("keeps the /app redirects and never asks about admins", async () => {
    expect((await visit("/app/expenses")).location).toBe("https://ledgerroll.com/login?next=%2Fapp%2Fexpenses");
    auth.sub = "user";
    expect((await visit("/app")).location).toBe("https://ledgerroll.com/mfa");
    expect(auth.rpc).not.toHaveBeenCalled();
  });
});
