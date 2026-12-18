import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("./actions", () => ({
  saveDesign: vi.fn(),
  readTemplateAction: vi.fn(),
}));

import { DesignForm } from "./design-form";

const values = {
  legal_name: "", website: "", registration_note: "", tagline: "", brand_color: "", accent_color: "",
  logo_data_url: "", payment_methods: "", invoice_footer: "", invoice_notes: "",
};

describe("DesignForm uploads", () => {
  it("adds a camera control beside the template and logo pickers", () => {
    const html = renderToStaticMarkup(<DesignForm businessId="6f1c1f9e-7a7b-4d3a-9a51-6d0f3b0b8a11" values={values} />);
    expect(html).toContain("Upload template");
    expect(html).toContain("Upload logo");
    const cameras = html.match(/capture="environment"/g) ?? [];
    expect(cameras.length).toBe(2);
    expect(html).toContain('accept="image/*"');
  });
});