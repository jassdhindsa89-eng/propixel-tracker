import { describe, expect, it } from "vitest";
import { authPageHref, confirmRedirect, requiredRedirect, safeNext, SIGN_IN_PATH, SIGN_UP_PATH } from "./auth-rules";

describe("authPageHref", () => {
  it("points at the dedicated pages", () => {
    expect(SIGN_UP_PATH).toBe("/signup");
    expect(SIGN_IN_PATH).toBe("/login");
  });
  it("leaves next off when it is missing or the default", () => {
    expect(authPageHref(SIGN_UP_PATH, undefined)).toBe("/signup");
    expect(authPageHref(SIGN_UP_PATH, null)).toBe("/signup");
    expect(authPageHref(SIGN_IN_PATH, "/app")).toBe("/login");
  });
  it("carries a safe next, encoded", () => {
    expect(authPageHref(SIGN_UP_PATH, "/app/b/1?tab=x")).toBe("/signup?next=%2Fapp%2Fb%2F1%3Ftab%3Dx");
    expect(authPageHref(SIGN_IN_PATH, "/admin")).toBe("/login?next=%2Fadmin");
  });
  it("drops unsafe or repeated next values", () => {
    expect(authPageHref(SIGN_UP_PATH, "//evil.example")).toBe("/signup");
    expect(authPageHref(SIGN_UP_PATH, "https://evil.example")).toBe("/signup");
    expect(authPageHref(SIGN_UP_PATH, "/\\evil.example")).toBe("/signup");
    expect(authPageHref(SIGN_UP_PATH, ["/admin", "/admin"])).toBe("/signup");
  });
});

const out = { signedIn: false, currentLevel: null, nextLevel: null } as const;
const aal1 = { signedIn: true, currentLevel: "aal1", nextLevel: "aal1" } as const;
const aal2 = { signedIn: true, currentLevel: "aal2", nextLevel: "aal2" } as const;

describe("requiredRedirect", () => {
  it("signed-out visitors go to login from /app pages", () => {
    expect(requiredRedirect("/app", out)).toBe("/login?next=%2Fapp");
    expect(requiredRedirect("/app/expenses", out)).toBe("/login?next=%2Fapp%2Fexpenses");
  });
  it("signed in without MFA goes to /mfa", () => {
    expect(requiredRedirect("/app", aal1)).toBe("/mfa");
  });
  it("signed in with MFA passes", () => {
    expect(requiredRedirect("/app", aal2)).toBeNull();
  });
  it("public pages are open", () => {
    expect(requiredRedirect("/login", out)).toBeNull();
    expect(requiredRedirect("/application-form", out)).toBeNull();
  });
  it("password reset pages are open to signed-out and aal1 visitors", () => {
    for (const path of ["/forgot-password", "/reset-password", "/auth/confirm"]) {
      expect(requiredRedirect(path, out)).toBeNull();
      expect(requiredRedirect(path, aal1)).toBeNull();
      expect(requiredRedirect(path, aal2)).toBeNull();
    }
  });
  it("/mfa needs a signed-in user", () => {
    expect(requiredRedirect("/mfa", out)).toBe("/login");
    expect(requiredRedirect("/mfa", aal1)).toBeNull();
  });
});

describe("requiredRedirect for /admin", () => {
  it("signed-out visitors go to login and come back to the page they asked for", () => {
    expect(requiredRedirect("/admin", out)).toBe("/login?next=%2Fadmin");
    expect(requiredRedirect("/admin/accounts", out, "?filter=pending&page=2")).toBe(
      "/login?next=%2Fadmin%2Faccounts%3Ffilter%3Dpending%26page%3D2",
    );
  });
  it("signed in without two-step goes to /mfa and comes back", () => {
    expect(requiredRedirect("/admin", aal1)).toBe("/mfa?next=%2Fadmin");
    expect(requiredRedirect("/admin/health", { ...aal1, nextLevel: "aal2" })).toBe("/mfa?next=%2Fadmin%2Fhealth");
    expect(requiredRedirect("/admin", { ...aal1, currentLevel: null })).toBe("/mfa?next=%2Fadmin");
  });
  it("fully signed in is not redirected", () => expect(requiredRedirect("/admin/accounts", aal2)).toBeNull());
  it("only covers /admin and pages under it", () => {
    expect(requiredRedirect("/administrator", out)).toBeNull();
    expect(requiredRedirect("/admin-x", aal1)).toBeNull();
  });
  it("the page to come back to survives /login and /mfa unchanged", () => {
    const target = requiredRedirect("/admin/accounts", out, "?q=a%26b")!;
    expect(safeNext(new URL(target, "http://x").searchParams.get("next"))).toBe("/admin/accounts?q=a%26b");
  });
  it("an address that fails the open-redirect check comes back to /admin", () => {
    expect(requiredRedirect("/admin/\\evil.example", out)).toBe("/login?next=%2Fadmin");
    expect(requiredRedirect("/admin", out, "?next=https://evil.example")).toBe(
      "/login?next=%2Fadmin%3Fnext%3Dhttps%3A%2F%2Fevil.example",
    );
  });
});

describe("safeNext", () => {
  it("keeps same-site paths", () => expect(safeNext("/app/expenses")).toBe("/app/expenses"));
  it("blocks other sites", () => {
    expect(safeNext("https://evil.example")).toBe("/app");
    expect(safeNext("//evil.example")).toBe("/app");
    expect(safeNext("/\\evil.example")).toBe("/app");
    expect(safeNext(null)).toBe("/app");
  });
  it("allows the reset page", () => expect(safeNext("/reset-password")).toBe("/reset-password"));
  it("blocks tricks browsers turn into another site", () => {
    expect(safeNext("/\t/evil.example")).toBe("/app");
    expect(safeNext("/\n/evil.example")).toBe("/app");
    expect(safeNext("/app\\..\\evil")).toBe("/app");
    expect(safeNext("javascript:alert(1)")).toBe("/app");
    expect(safeNext("")).toBe("/app");
  });
  it("keeps query strings", () => expect(safeNext("/app/invoices?year=2026")).toBe("/app/invoices?year=2026"));
});

describe("confirmRedirect", () => {
  it("sends verified recovery links to /reset-password, which asks for the code when needed", () => {
    expect(confirmRedirect({ next: "/reset-password", type: null, verified: true })).toBe("/reset-password");
    expect(confirmRedirect({ next: null, type: "recovery", verified: true })).toBe("/reset-password");
  });
  it("sends failed recovery links to the reset page's expired message", () => {
    expect(confirmRedirect({ next: "/reset-password", type: null, verified: false })).toBe("/reset-password?error=expired");
    expect(confirmRedirect({ next: null, type: "recovery", verified: false })).toBe("/reset-password?error=expired");
  });
  it("keeps the MFA step for every other link", () => {
    expect(confirmRedirect({ next: null, type: "signup", verified: true })).toBe("/mfa?next=%2Fapp");
    expect(confirmRedirect({ next: "/app/expenses", type: null, verified: true })).toBe("/mfa?next=%2Fapp%2Fexpenses");
    expect(confirmRedirect({ next: null, type: "signup", verified: false })).toBe("/login");
  });
  it("never redirects off-site", () => {
    expect(confirmRedirect({ next: "https://evil.example", type: null, verified: true })).toBe("/mfa?next=%2Fapp");
    expect(confirmRedirect({ next: "//evil.example", type: null, verified: true })).toBe("/mfa?next=%2Fapp");
    expect(confirmRedirect({ next: "/\\evil.example", type: null, verified: false })).toBe("/login");
  });
});
