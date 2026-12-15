import { describe, expect, it } from "vitest";
import { requiredRedirect, safeNext } from "./auth-rules";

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
  it("/mfa needs a signed-in user", () => {
    expect(requiredRedirect("/mfa", out)).toBe("/login");
    expect(requiredRedirect("/mfa", aal1)).toBeNull();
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
});
