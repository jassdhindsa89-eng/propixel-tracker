import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ sub: null as string | null, level: "aal1", admin: false }));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error("redirect " + to); },
  notFound: () => { throw new Error("not found"); },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getClaims: async () => ({ data: auth.sub ? { claims: { sub: auth.sub, email: "admin@example.com" } } : null }),
      mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: auth.level } }) },
    },
    rpc: async () => ({ data: auth.admin, error: null }),
  }),
}));

import { requireAdmin } from "./admin";
import { requireSession } from "./auth";

beforeEach(() => { Object.assign(auth, { sub: null, level: "aal1", admin: false }); });

describe("requireAdmin", () => {
  it("sends a signed-out visitor to /login, then back to /admin", async () => {
    await expect(requireAdmin()).rejects.toThrow("redirect /login?next=%2Fadmin");
  });
  it("sends someone without two-step to /mfa, even an admin", async () => {
    Object.assign(auth, { sub: "user", admin: true });
    await expect(requireAdmin()).rejects.toThrow("redirect /mfa?next=%2Fadmin");
  });
  it("answers 404 to anyone fully signed in who isn't an admin", async () => {
    Object.assign(auth, { sub: "user", level: "aal2" });
    await expect(requireAdmin()).rejects.toThrow("not found");
  });
  it("lets an admin with two-step through", async () => {
    Object.assign(auth, { sub: "user", level: "aal2", admin: true });
    await expect(requireAdmin()).resolves.toMatchObject({ userId: "user" });
  });
});

describe("requireSession", () => {
  it("keeps the plain redirects when no page is given", async () => {
    await expect(requireSession()).rejects.toThrow(/^redirect \/login$/);
    auth.sub = "user";
    await expect(requireSession()).rejects.toThrow(/^redirect \/mfa$/);
  });
});
