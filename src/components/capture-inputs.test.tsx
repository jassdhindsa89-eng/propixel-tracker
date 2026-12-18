import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CAMERA_ACCEPT, CAMERA_CAPTURE, CaptureInputs } from "./capture-inputs";

describe("CaptureInputs", () => {
  it("puts a rear-camera control beside a file picker", () => {
    const html = renderToStaticMarkup(
      <CaptureInputs multiple fileAccept="application/pdf,image/jpeg" onPick={() => {}} />,
    );
    expect(html).toContain("Take photo");
    expect(html).toContain("Upload file");
    expect(html).toContain(`accept="${CAMERA_ACCEPT}"`);
    expect(html).toContain(`capture="${CAMERA_CAPTURE}"`);
    expect(html).toContain('accept="application/pdf,image/jpeg"');
    expect(html).toContain("multiple");
    expect(html).toContain("min-h-11");
    const cameraAt = html.indexOf('capture="environment"');
    const cameraTag = html.slice(Math.max(0, cameraAt - 80), cameraAt + 40);
    expect(cameraTag).not.toContain("multiple");
  });

  it("renders a 44px camera button for the mobile header", () => {
    const html = renderToStaticMarkup(
      <CaptureInputs variant="camera" busy fileAccept="image/*" cameraLabel="Take a photo of a receipt, invoice, or document" onPick={() => {}} />,
    );
    expect(html).toContain("Take a photo of a receipt, invoice, or document");
    expect(html).toContain('capture="environment"');
    expect(html).toContain('accept="image/*"');
    expect(html).toContain("size-11");
    expect(html).not.toContain("Upload file");
  });
});
