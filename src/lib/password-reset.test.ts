import { describe, expect, it, vi } from "vitest";
import {
  EmailSchema,
  NewPasswordSchema,
  RATE_LIMITED_MESSAGE,
  RESET_CODE_STEP_PATH,
  RESET_NEEDS_CODE_MESSAGE,
  RESET_SENT_MESSAGE,
  canResetPassword,
  passwordUpdateError,
  resetAccess,
  resetRequestReply,
} from "./password-reset";

describe("EmailSchema", () => {
  it("trims and lowercases", () => expect(EmailSchema.parse("  Me@Example.COM ")).toBe("me@example.com"));
  it("rejects bad or overlong addresses", () => {
    expect(EmailSchema.safeParse("not-an-email").success).toBe(false);
    expect(EmailSchema.safeParse("a".repeat(250) + "@x.ca").success).toBe(false);
  });
});

describe("NewPasswordSchema", () => {
  const pw = "correct horse battery";
  it("accepts matching passwords of 12-128 characters", () => {
    expect(NewPasswordSchema.safeParse({ password: pw, confirm: pw }).success).toBe(true);
  });
  it("rejects short, long, and mismatched passwords", () => {
    const short = NewPasswordSchema.safeParse({ password: "short", confirm: "short" });
    expect(short.success ? "" : short.error.issues[0]?.message).toBe("Use at least 12 characters.");
    expect(NewPasswordSchema.safeParse({ password: "x".repeat(129), confirm: "x".repeat(129) }).success).toBe(false);
    const mismatch = NewPasswordSchema.safeParse({ password: pw, confirm: pw + "!" });
    expect(mismatch.success ? "" : mismatch.error.issues[0]?.message).toBe("The passwords don't match.");
  });
});

describe("resetRequestReply", () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  it("logs only the error code, never an email address", () => {
    const lines: unknown[][] = [];
    resetRequestReply({ status: 429, code: "over_email_send_rate_limit" }, (...a) => lines.push(a));
    resetRequestReply({ status: 500 }, (...a) => lines.push(a));
    resetRequestReply(null, (...a) => lines.push(a));
    expect(lines).toEqual([
      ["password reset request failed", "over_email_send_rate_limit"],
      ["password reset request failed", 500],
    ]);
  });
  it("is neutral on success and on errors that could reveal an account", () => {
    expect(resetRequestReply(null)).toEqual({ info: RESET_SENT_MESSAGE });
    expect(resetRequestReply({ status: 400, code: "user_not_found" })).toEqual({ info: RESET_SENT_MESSAGE });
    expect(resetRequestReply({ status: 500, code: "unexpected_failure" })).toEqual({ info: RESET_SENT_MESSAGE });
  });
  it("stays neutral when rate limited, so replies never differ between emails", () => {
    expect(resetRequestReply({ status: 429 })).toEqual({ info: RESET_SENT_MESSAGE });
    expect(resetRequestReply({ status: 400, code: "over_email_send_rate_limit" })).toEqual({ info: RESET_SENT_MESSAGE });
    expect(resetRequestReply({ status: 429, code: "over_request_rate_limit" })).toEqual({ info: RESET_SENT_MESSAGE });
  });
});

describe("passwordUpdateError", () => {
  it("explains common failures", () => {
    expect(passwordUpdateError({ code: "same_password", status: 422 }).error).toMatch(/haven't used/);
    expect(passwordUpdateError({ code: "weak_password", status: 422 }).error).toMatch(/too weak/);
    expect(passwordUpdateError({ status: 429 }).error).toBe(RATE_LIMITED_MESSAGE);
  });
  it("flags expired sessions so the form offers a new link", () => {
    expect(passwordUpdateError({ code: "session_not_found", status: 403 }).expired).toBe(true);
    expect(passwordUpdateError({ status: 401 }).expired).toBe(true);
  });
  it("sends insufficient_aal to the code step instead of calling the session expired", () => {
    const r = passwordUpdateError({ code: "insufficient_aal", status: 401 });
    expect(r).toEqual({ error: RESET_NEEDS_CODE_MESSAGE, needsCode: true });
    expect(r.expired).toBeUndefined();
  });
  it("falls back to a generic message", () => {
    expect(passwordUpdateError({ status: 500 })).toEqual({ error: "Could not update your password. Try again." });
  });
});

describe("resetAccess / canResetPassword", () => {
  const link = [{ method: "otp" }];
  it("refuses signed-out visitors", () => {
    expect(resetAccess({ signedIn: false, currentLevel: null, nextLevel: null, amr: null })).toBe("deny");
  });
  it("keeps the aal1 recovery path for accounts with no authenticator", () => {
    for (const amr of [link, [{ method: "recovery" }], ["otp"]]) {
      expect(resetAccess({ signedIn: true, currentLevel: "aal1", nextLevel: "aal1", amr })).toBe("allow");
      expect(canResetPassword({ signedIn: true, currentLevel: "aal1", nextLevel: "aal1", amr })).toBe(true);
    }
  });
  it("asks for the authenticator code when a recovery session has a verified factor", () => {
    const s = { signedIn: true, currentLevel: "aal1", nextLevel: "aal2", amr: link };
    expect(resetAccess(s)).toBe("code");
    expect(canResetPassword(s)).toBe(false);
  });
  it("allows the recovery session once the code is entered (aal2)", () => {
    const s = { signedIn: true, currentLevel: "aal2", nextLevel: "aal2", amr: [{ method: "otp" }, { method: "totp" }] };
    expect(resetAccess(s)).toBe("allow");
  });
  it("refuses a password-only session that skipped MFA, with or without an authenticator", () => {
    for (const nextLevel of ["aal1", "aal2"]) {
      expect(resetAccess({ signedIn: true, currentLevel: "aal1", nextLevel, amr: [{ method: "password" }] })).toBe("deny");
      expect(resetAccess({ signedIn: true, currentLevel: "aal1", nextLevel, amr: [] })).toBe("deny");
    }
  });
  it("allows a fully signed-in (aal2) session", () => {
    expect(canResetPassword({ signedIn: true, currentLevel: "aal2", nextLevel: "aal2", amr: [{ method: "password" }, { method: "totp" }] })).toBe(true);
  });
  it("points the code step back at the reset form", () => {
    expect(RESET_CODE_STEP_PATH).toBe("/mfa?next=%2Freset-password");
  });
});
