import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { securitySender, sendSecurityAlert } from "./security-email";

describe("security alerts", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("send from LedgerRoll on the first verified domain", () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    expect(securitySender(["ledgerroll.com", "propixelit.ca"])).toBe("LedgerRoll <no-reply@ledgerroll.com>");
    expect(securitySender([])).toBeNull();
  });
  it("are skipped, without throwing, when email is not set up", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(sendSecurityAlert({ to: "a@example.com", subject: "x", lines: ["y"] })).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
