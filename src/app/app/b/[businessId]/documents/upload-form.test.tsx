import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
vi.mock("./actions", () => ({
  startUpload: vi.fn(),
  readUploadedDocument: vi.fn(),
  cancelUpload: vi.fn(),
}));

import { UploadForm } from "./upload-form";

describe("UploadForm", () => {
  it("offers a camera and a multi-file picker for documents and receipts", () => {
    const html = renderToStaticMarkup(<UploadForm businessId="6f1c1f9e-7a7b-4d3a-9a51-6d0f3b0b8a11" />);
    expect(html).toContain("Take photo");
    expect(html).toContain("Upload files");
    expect(html).toContain('capture="environment"');
    expect(html).toContain('accept="image/*"');
    expect(html).toContain("application/pdf");
    expect(html).toContain("image/heic");
    expect(html).toContain("multiple");
    expect(html).toContain("Large phone photos are reduced automatically.");
  });

  it("keeps invoice import to a single file", () => {
    const html = renderToStaticMarkup(<UploadForm businessId="6f1c1f9e-7a7b-4d3a-9a51-6d0f3b0b8a11" mode="invoice" />);
    expect(html).toContain("Take photo");
    expect(html).toContain("Upload file");
    expect(html).toContain("One invoice at a time");
    const fileInput = html.split("Upload file")[1] ?? "";
    expect(fileInput).not.toContain("multiple");
  });
});
