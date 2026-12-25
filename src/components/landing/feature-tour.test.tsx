import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { FeatureTour, tabKeyTarget } from "./feature-tour";

describe("tabKeyTarget", () => {
  it("moves with the arrows and wraps around", () => {
    expect(tabKeyTarget("ArrowRight", 0, 3)).toBe(1);
    expect(tabKeyTarget("ArrowRight", 2, 3)).toBe(0);
    expect(tabKeyTarget("ArrowLeft", 0, 3)).toBe(2);
    expect(tabKeyTarget("ArrowDown", 1, 3)).toBe(2);
    expect(tabKeyTarget("ArrowUp", 1, 3)).toBe(0);
  });

  it("jumps with Home and End and ignores other keys", () => {
    expect(tabKeyTarget("Home", 2, 3)).toBe(0);
    expect(tabKeyTarget("End", 0, 3)).toBe(2);
    expect(tabKeyTarget("Enter", 1, 3)).toBeNull();
    expect(tabKeyTarget("a", 1, 3)).toBeNull();
    expect(tabKeyTarget("ArrowRight", 0, 0)).toBeNull();
  });
});

describe("FeatureTour", () => {
  const html = renderToStaticMarkup(
    <FeatureTour
      label="Features"
      tabs={[
        { id: "one", label: "One", panel: <p>First panel</p> },
        { id: "two", label: "Two", panel: <p>Second panel</p> },
      ]}
    />,
  );

  it("renders a labelled tab list with one tab stop", () => {
    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-label="Features"');
    expect(html.match(/role="tab"/g)).toHaveLength(2);
    expect(html.match(/aria-selected="true"/g)).toHaveLength(1);
    expect(html.match(/tabindex="0"/g)).toHaveLength(3); // the selected tab and both panels
    expect(html.match(/tabindex="-1"/g)).toHaveLength(1);
    expect(html).toContain("min-h-11");
    expect(html).toContain("focus-visible:outline-2");
  });

  it("puts every panel in the page, showing only the first", () => {
    expect(html).toContain("First panel");
    expect(html).toContain("Second panel");
    expect(html.match(/role="tabpanel"/g)).toHaveLength(2);
    expect(html.match(/hidden=""/g)).toHaveLength(1);
    expect(html.indexOf("hidden")).toBeGreaterThan(html.indexOf("First panel"));
  });

  it("only animates panels when motion is allowed", () => {
    expect(html).toContain("motion-safe:animate-");
    expect(html).not.toMatch(/(?<!motion-safe:)animate-\[/);
  });
});
