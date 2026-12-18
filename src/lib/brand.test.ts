import { describe, expect, it } from "vitest";
import { authConfirmUrl, passwordResetUrl, requestOrigin, sentWithProduct } from "./brand";

describe("authConfirmUrl", () => {
  it("allows both production sites", () => {
    expect(authConfirmUrl("https://ledgerroll.com")).toBe("https://ledgerroll.com/auth/confirm");
    expect(authConfirmUrl("https://www.ledgerroll.com")).toBe("https://www.ledgerroll.com/auth/confirm");
    expect(authConfirmUrl("https://propixel-tracker.vercel.app")).toBe("https://propixel-tracker.vercel.app/auth/confirm");
  });

  it("allows local development and this project's preview hosts", () => {
    expect(authConfirmUrl("http://localhost:3000")).toBe("http://localhost:3000/auth/confirm");
    expect(authConfirmUrl("http://127.0.0.1:3000")).toBe("http://127.0.0.1:3000/auth/confirm");
    expect(authConfirmUrl("https://propixel-tracker-git-rebrand-team.vercel.app")).toBe(
      "https://propixel-tracker-git-rebrand-team.vercel.app/auth/confirm",
    );
  });

  it("rejects other origins", () => {
    expect(authConfirmUrl("https://evil.example")).toBeUndefined();
    expect(authConfirmUrl("http://ledgerroll.com")).toBeUndefined();
    expect(authConfirmUrl("https://ledgerroll.com.evil.test")).toBeUndefined();
    expect(authConfirmUrl("https://not-propixel-tracker-x.vercel.app")).toBeUndefined();
    expect(authConfirmUrl("https://ledgerroll.com/auth/confirm")).toBeUndefined();
    expect(authConfirmUrl("")).toBeUndefined();
    expect(authConfirmUrl(null)).toBeUndefined();
  });
});

describe("passwordResetUrl", () => {
  it("lands on /auth/confirm with next=/reset-password on the current site", () => {
    expect(passwordResetUrl("https://ledgerroll.com")).toBe("https://ledgerroll.com/auth/confirm?next=%2Freset-password");
    expect(passwordResetUrl("http://localhost:3000")).toBe("http://localhost:3000/auth/confirm?next=%2Freset-password");
    expect(passwordResetUrl("https://propixel-tracker.vercel.app")).toBe(
      "https://propixel-tracker.vercel.app/auth/confirm?next=%2Freset-password",
    );
  });
  it("falls back to the production site for unknown origins", () => {
    expect(passwordResetUrl("https://evil.example")).toBe("https://ledgerroll.com/auth/confirm?next=%2Freset-password");
    expect(passwordResetUrl(null)).toBe("https://ledgerroll.com/auth/confirm?next=%2Freset-password");
  });
  it("leaves the plain confirm URL unchanged without next", () => {
    expect(authConfirmUrl("https://ledgerroll.com")).toBe("https://ledgerroll.com/auth/confirm");
  });
});

describe("requestOrigin", () => {
  const read = (headers: Headers) => requestOrigin((name) => headers.get(name));

  it("prefers the browser Origin", () => {
    expect(read(new Headers({ origin: "https://ledgerroll.com", host: "propixel-tracker.vercel.app" }))).toBe("https://ledgerroll.com");
  });

  it("uses the forwarded host when Origin is missing", () => {
    expect(read(new Headers({ "x-forwarded-host": "propixel-tracker.vercel.app", "x-forwarded-proto": "https" }))).toBe(
      "https://propixel-tracker.vercel.app",
    );
  });

  it("treats a bare localhost host as http", () => {
    expect(read(new Headers({ host: "localhost:3000" }))).toBe("http://localhost:3000");
  });
});

describe("sentWithProduct", () => {
  it("credits LedgerRoll on the production site", () => {
    const line = sentWithProduct();
    expect(line.text).toBe("Sent with LedgerRoll (https://ledgerroll.com)");
    expect(line.html).toContain('href="https://ledgerroll.com"');
    expect(line.html).toContain("LedgerRoll");
  });
});
