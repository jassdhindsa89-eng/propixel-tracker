import { describe, expect, it } from "vitest";
import {
  EmailSchema,
  NewPasswordSchema,
  RATE_LIMITED_MESSAGE,
  RESET_SENT_MESSAGE,
  canResetPassword,
  passwordUpdateError,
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
  it("is neutral on success and on errors that could reveal an account", () => {
    expect(resetRequestReply(null)).toEqual({ info: RESET_SENT_MESSAGE });
    expect(resetRequestReply({ status: 400, code: "user_not_found" })).toEqual({ info: RESET_SENT_MESSAGE });
    expect(resetRequestReply({ status: 500, code: "unexpected_failure" })).toEqual({ info: RESET_SENT_MESSAGE });
  });
  it("reports rate limits", () => {
    expect(resetRequestReply({ status: 429 })).toEqual({ error: RATE_LIMITED_MESSAGE });
    expect(resetRequestReply({ status: 400, code: "over_email_send_rate_limit" })).toEqual({ error: RATE_LIMITED_MESSAGE });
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
  it("falls back to a generic message", () => {
    expect(passwordUpdateError({ status: 500 })).toEqual({ error: "Could not update your password. Try again." });
  });
});

describe("canResetPassword", () => {
  it("refuses signed-out visitors", () => {
    expect(canResetPassword({ signedIn: false, currentLevel: null, amr: null })).toBe(false);
  });
  it("allows an aal1 session from an email link", () => {
    expect(canResetPassword({ signedIn: true, currentLevel: "aal1", amr: [{ method: "otp" }] })).toBe(true);
    expect(canResetPassword({ signedIn: true, currentLevel: "aal1", amr: [{ method: "recovery" }] })).toBe(true);
    expect(canResetPassword({ signedIn: true, currentLevel: "aal1", amr: ["otp"] })).toBe(true);
  });
  it("refuses a password-only session that skipped MFA", () => {
    expect(canResetPassword({ signedIn: true, currentLevel: "aal1", amr: [{ method: "password" }] })).toBe(false);
    expect(canResetPassword({ signedIn: true, currentLevel: "aal1", amr: [] })).toBe(false);
  });
  it("allows a fully signed-in (aal2) session", () => {
    expect(canResetPassword({ signedIn: true, currentLevel: "aal2", amr: [{ method: "password" }, { method: "totp" }] })).toBe(true);
  });
});
