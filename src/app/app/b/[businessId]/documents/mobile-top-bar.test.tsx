import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
vi.mock("./actions", () => ({
  startUpload: vi.fn(),
  readUploadedDocument: vi.fn(),
  cancelUpload: vi.fn(),
}));

import { MobileTopBar } from "./mobile-top-bar";

describe("MobileTopBar", () => {
  it("hides on large screens and offers a one-tap camera for the active business", () => {
    const html = renderToStaticMarkup(
      <MobileTopBar businessId="6f1c1f9e-7a7b-4d3a-9a51-6d0f3b0b8a11" name="North Shore Dental" onOpenMenu={() => {}} />,
    );
    expect(html).toContain("lg:hidden");
    expect(html).toContain("North Shore Dental");
    expect(html).toContain("Open menu");
    expect(html).toContain('capture="environment"');
    expect(html).toContain('accept="image/*"');
    expect(html).toContain("Take a photo of a receipt, invoice, or document");
    expect(html).toContain("size-11");
  });
});
