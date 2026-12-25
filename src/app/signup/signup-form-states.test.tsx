import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/app/login/actions", () => ({ signIn: vi.fn(), signUp: vi.fn() }));

const state = vi.hoisted(() => ({ current: {} as { error?: string; info?: string }, pending: false }));
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return { ...actual, useActionState: () => [state.current, () => {}, state.pending] };
});

import { SignupForm } from "./signup-form";

describe("SignupForm states (what signUp returns)", () => {
  beforeEach(() => {
    state.current = {};
    state.pending = false;
  });

  it("shows the server error in an alert the form is described by", () => {
    state.current = { error: "Use at least 12 characters." };
    const html = renderToStaticMarkup(<SignupForm />);
    const m = html.match(/<p id="([^"]+)" role="alert"[^>]*>Use at least 12 characters\.<\/p>/);
    expect(m).not.toBeNull();
    expect(html).toMatch(new RegExp(`<form [^>]*aria-describedby="${m![1]}"`));
  });

  it("replaces the form with the confirmation message on success", () => {
    state.current = { info: "Check your email to confirm your account, then sign in." };
    const html = renderToStaticMarkup(<SignupForm signInHref="/login" />);
    expect(html).toContain('role="status"');
    expect(html).toContain("Check your email to confirm your account, then sign in.");
    expect(html).toContain("check your spam folder");
    expect(html).toMatch(/<a [^>]*href="\/login"[^>]*>Go to sign in<\/a>/);
    expect(html).not.toContain("<form");
  });

  it("disables the button while the account is being created", () => {
    state.pending = true;
    const html = renderToStaticMarkup(<SignupForm />);
    expect(html).toMatch(/<button type="submit" disabled=""[^>]*>Creating account…<\/button>/);
  });
});
