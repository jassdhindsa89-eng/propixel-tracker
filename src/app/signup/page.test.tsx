import { describe, expect, it, vi } from "vitest";
import { prerender } from "react-dom/static";

vi.mock("@/app/login/actions", () => ({ signIn: vi.fn(), signUp: vi.fn() }));

import SignupPage, { metadata } from "./page";

async function render(params: Record<string, string | string[]> = {}): Promise<string> {
  const { prelude } = await prerender(<SignupPage params={Promise.resolve({})} searchParams={Promise.resolve(params)} />);
  return new Response(prelude).text();
}

const links = (html: string, label: string) =>
  [...html.matchAll(/<a [^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].filter(([, , text]) => text === label).map(([, href]) => href);

describe("signup page", () => {
  it("is titled Create account", () => {
    expect(metadata.title).toBe("Create account");
  });

  it("has one main heading, the form and a main landmark", async () => {
    const html = await render();
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*>Create your account<\/h1>/);
    expect(html).toContain('<main id="main"');
    expect(html).toContain(">Create account</button>");
  });

  it("links the wordmark home and Sign in to /login", async () => {
    const html = await render();
    expect(html).toMatch(/<a [^>]*href="\/"[^>]*><img[^>]*alt="LedgerRoll"/);
    expect(links(html, "Sign in")).toEqual(["/login", "/login"]);
  });

  it("keeps a safe next on the Sign in links and drops an unsafe one", async () => {
    expect(links(await render({ next: "/app/b/1" }), "Sign in")).toEqual(["/login?next=%2Fapp%2Fb%2F1", "/login?next=%2Fapp%2Fb%2F1"]);
    expect(links(await render({ next: "//evil.example" }), "Sign in")).toEqual(["/login", "/login"]);
  });

  it("explains what to expect, in the order it really happens", async () => {
    const html = await render();
    expect(html).toContain("Built for Canadian small businesses");
    expect(html).toContain("stored in Canada");
    expect(html).toContain("two-step sign-in");
    const order = ["Confirm your email", "Set up your authenticator app", "Add your business"].map((s) => html.indexOf(s));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).toContain("Name your business and pick your province to get started.");
    expect(html).toContain("No credit card required to get started.");
  });

  it("makes no price, plan or trial claims and has no draft legal links", async () => {
    const html = await render();
    expect(html).not.toMatch(/pricing|\bprices?\b|\$\d|per month|\/mo\b|subscribe|subscription|upgrade|checkout|\btrial\b|14-day/i);
    expect(html).not.toMatch(/href="[^"]*\/(privacy|terms)\b/i);
    expect(html).not.toMatch(/privacy policy|terms of (service|use)/i);
  });

  it("keeps the brand and credit", async () => {
    const html = await render();
    expect(html).toContain("/brand/ledgerroll-horizontal-light.svg");
    expect(html).toContain("https://propixelit.ca");
  });
});
