import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import Home from "./page";

describe("landing page", () => {
  const html = renderToStaticMarkup(<Home />);

  it("has one main heading, a skip link and a main landmark", () => {
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toContain('href="#main"');
    expect(html).toContain('<main id="main"');
    expect(html).toContain('aria-label="Main"');
  });

  it("links every in-page anchor to a section that exists", () => {
    for (const [, target] of html.matchAll(/href="#([^"]+)"/g)) {
      expect(html).toContain(`id="${target}"`);
    }
  });

  const links = (label: string) =>
    [...html.matchAll(/<a [^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].filter(([, , text]) => text === label).map(([, href]) => href);

  it("sends Sign in to the sign-in form through the guarded app", () => {
    expect(links("Sign in")).toEqual(["/app"]);
  });

  it("opens the create-account page from every Get started", () => {
    const hrefs = links("Get started");
    expect(hrefs).toHaveLength(2);
    for (const href of hrefs) expect(href).toBe("/signup");
    expect(html).not.toContain("mode=signup");
  });

  it("has no privacy or terms links, including in the shared header and footer", () => {
    expect(html).not.toMatch(/href="[^"]*\/(privacy|terms)\b/i);
    expect(html).not.toMatch(/privacy policy|terms of (service|use)/i);
  });

  it("shows no prices and nothing to buy", () => {
    expect(html).not.toMatch(/pricing|\bprices?\b|per month|\/mo\b|\/month|a month|subscribe|subscription|buy now|upgrade|checkout/i);
    expect(html).not.toMatch(/\b(starter|founding member|pro plan)\b/i);
  });

  it("marks every sample preview as an example", () => {
    const previews = html.match(/<figure/g) ?? [];
    const badges = html.match(/>Example<\/span>/g) ?? [];
    expect(previews.length).toBeGreaterThan(0);
    expect(badges).toHaveLength(previews.length);
  });

  it("does not promise extra businesses straight away", () => {
    expect(html).not.toMatch(/second business any time/i);
    expect(html).not.toMatch(/one login can hold several businesses/i);
    expect(html).toContain("Name your business and pick your province to set it up.");
    expect(html).toContain("separate from any other business");
  });

  it("makes no customer claims", () => {
    expect(html).not.toMatch(/testimonial|trusted by|\d+\+? (customers|businesses|users)|★|rating/i);
  });

  it("keeps the brand and credit", () => {
    expect(html).toContain("/brand/ledgerroll-horizontal-light.svg");
    expect(html).toContain("https://propixelit.ca");
  });
});
