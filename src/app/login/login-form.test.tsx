import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("./actions", () => ({ signIn: vi.fn(), signUp: vi.fn() }));

import { LoginForm } from "./login-form";

describe("LoginForm", () => {
  it("opens on the sign-in form by default", () => {
    const html = renderToStaticMarkup(<LoginForm next="/app" />);
    expect(html).toContain(">Sign in</button>");
    expect(html).toContain("New here? Create an account");
    expect(html).toContain('autoComplete="current-password"');
    expect(html).toContain("Forgot password?");
  });

  it("opens on the create-account form when asked (Get started)", () => {
    const html = renderToStaticMarkup(<LoginForm next="/app" initialMode="up" />);
    expect(html).toContain(">Create account</button>");
    expect(html).toContain("Have an account? Sign in");
    expect(html).toContain('autoComplete="new-password"');
    expect(html).not.toContain("Forgot password?");
  });
});
