import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { LATEST_RATE_YEAR } from "@/lib/cra-mileage";
import { money } from "@/lib/format";
import { estimateAllowance } from "@/lib/mileage-estimate";
import { EXAMPLE_KM, MileageEstimator } from "./mileage-estimator";

describe("MileageEstimator", () => {
  const html = renderToStaticMarkup(<MileageEstimator />);

  it("shows the example figure from the logbook arithmetic", () => {
    expect(html).toContain(money(estimateAllowance(EXAMPLE_KM, false).totalCents));
    expect(html).toContain(`Business kilometres in ${LATEST_RATE_YEAR}`);
  });

  it("labels every control and announces the result", () => {
    expect(html).toMatch(/<label for="([^"]+)-km"/);
    expect(html).toContain('aria-label="Business kilometres"');
    expect(html).toContain("<legend");
    expect(html.match(/type="radio"/g)).toHaveLength(2);
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("min-h-11");
  });

  it("says it is an example, not advice, and nothing is sent", () => {
    expect(html).toContain("Example allowance");
    expect(html).toContain("not tax advice");
    expect(html).toContain("nothing you type here is saved or sent");
  });

  it("only animates the bar when motion is allowed", () => {
    expect(html).toContain("motion-safe:transition-");
    expect(html).not.toMatch(/(?<![\w-]:)transition-\[/);
  });
});
