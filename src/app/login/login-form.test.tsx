import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("./actions", () => ({ signIn: vi.fn(), signUp: vi.fn() }));

import { LoginForm } from "./login-form";
import nextConfig, { SIGN_UP_REDIRECTS } from "../../../next.config";

describe("LoginForm", () => {
  it("is the sign-in form", () => {
    const html = renderToStaticMarkup(<LoginForm next="/app" />);
    expect(html).toContain(">Sign in</button>");
    expect(html).toContain('autoComplete="current-password"');
    expect(html).toContain("Forgot password?");
    expect(html).not.toContain("Create account</button>");
  });

  it("links New here to the create-account page instead of switching the form", () => {
    const html = renderToStaticMarkup(<LoginForm next="/app" />);
    expect(html).toMatch(/<a [^>]*href="\/signup"[^>]*>New here\? Create an account<\/a>/);
    expect(html).not.toMatch(/<button[^>]*type="button"[^>]*>New here/);
  });

  it("carries a non-default next to the create-account page", () => {
    const html = renderToStaticMarkup(<LoginForm next="/app/b/1" />);
    expect(html).toContain('href="/signup?next=%2Fapp%2Fb%2F1"');
  });
});

describe("/login?mode=signup redirect", () => {
  it("is configured in next.config", async () => {
    expect(await nextConfig.redirects?.()).toEqual(SIGN_UP_REDIRECTS);
  });

  it("sends only mode=signup to /signup, temporarily, with the query passed through", () => {
    expect(SIGN_UP_REDIRECTS).toEqual([
      {
        source: "/login",
        has: [{ type: "query", key: "mode", value: "signup" }],
        destination: "/signup",
        permanent: false,
      },
    ]);
  });
});
