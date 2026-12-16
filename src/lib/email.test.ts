import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { escapeHtml, senderFor } from "./email";

describe("senderFor", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("sends only from the business's own address on a verified domain", () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    expect(senderFor("Pro Pixel IT", "Accounts@PropixelIT.ca", ["propixelit.ca"])).toEqual({ ok: true, from: '"Pro Pixel IT" <accounts@propixelit.ca>' });
    expect(senderFor("Smith Dental", "drsmith@gmail.com", ["propixelit.ca"])).toEqual({ ok: false, reason: "unverified", domain: "gmail.com" });
    expect(senderFor("X", "", ["propixelit.ca"])).toEqual({ ok: false, reason: "no_email" });
    expect(senderFor('Evil" <x@y.z>', "a@propixelit.ca", ["propixelit.ca"])).toEqual({ ok: true, from: '"Evil x@y.z" <a@propixelit.ca>' });
  });
  it("is off until the key is set", () => {
    vi.stubEnv("RESEND_API_KEY", "");
    expect(senderFor("X", "a@propixelit.ca", ["propixelit.ca"]).ok).toBe(false);
  });
  it("escapes HTML", () => expect(escapeHtml(`<b>"Tom & Jerry's"</b>`)).toBe("&lt;b&gt;&quot;Tom &amp; Jerry&#39;s&quot;&lt;/b&gt;"));
});
