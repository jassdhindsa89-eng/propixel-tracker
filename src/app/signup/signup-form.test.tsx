import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PasswordSchema } from "@/lib/password-reset";

vi.mock("@/app/login/actions", () => ({ signIn: vi.fn(), signUp: vi.fn() }));

import { MISMATCH_MESSAGE, PASSWORD_MAX, PASSWORD_MIN, SignupForm } from "./signup-form";

describe("SignupForm", () => {
  const html = renderToStaticMarkup(<SignupForm signInHref="/login" />);

  it("uses the same password limits the server enforces", () => {
    expect(PasswordSchema.safeParse("a".repeat(PASSWORD_MIN - 1)).success).toBe(false);
    expect(PasswordSchema.safeParse("a".repeat(PASSWORD_MIN)).success).toBe(true);
    expect(PasswordSchema.safeParse("a".repeat(PASSWORD_MAX)).success).toBe(true);
    expect(PasswordSchema.safeParse("a".repeat(PASSWORD_MAX + 1)).success).toBe(false);
    expect(html).toContain(`At least ${PASSWORD_MIN} characters.`);
    expect(html).toContain(`minLength="${PASSWORD_MIN}"`);
  });

  it("labels every field", () => {
    for (const label of ["Email", "Password", "Confirm password"]) {
      const m = html.match(new RegExp(`<label for="([^"]+)"[^>]*>${label}</label>`));
      expect(m, label).not.toBeNull();
      expect(html).toContain(`id="${m![1]}"`);
    }
  });

  it("sends email and password only, never the confirm field", () => {
    expect(html).toContain('name="email"');
    expect(html).toContain('name="password"');
    expect(html.match(/name="/g)).toHaveLength(2);
    expect(html.match(/autoComplete="new-password"/g)).toHaveLength(2);
  });

  it("describes the password with its hint and has a show/hide toggle", () => {
    const hint = html.match(/<p id="([^"]+)"[^>]*>At least/);
    expect(hint).not.toBeNull();
    expect(html).toMatch(new RegExp(`<input [^>]*aria-describedby="${hint![1]}"[^>]*name="password"`));
    expect(html).toMatch(/<button type="button" aria-pressed="false" aria-controls="[^"]+ [^"]+"[^>]*>Show passwords<\/button>/);
  });

  it("has a live region ready for the mismatch error, empty at first", () => {
    expect(html).toMatch(/<p id="[^"]+-confirm-error" aria-live="polite"[^>]*><\/p>/);
    expect(html).not.toContain(MISMATCH_MESSAGE);
  });

  it("has the Create account button and a Sign in link", () => {
    expect(html).toContain('<button type="submit"');
    expect(html).toContain(">Create account</button>");
    expect(html).toMatch(/Already have an account\?.*<a [^>]*href="\/login"[^>]*>Sign in<\/a>/);
  });
});
