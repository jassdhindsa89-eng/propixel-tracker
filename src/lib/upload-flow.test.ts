import { describe, expect, it } from "vitest";
import { uploadDestination, uploadStatusLabel, withEarlierSaved } from "./upload-flow";

const biz = "6f1c1f9e-7a7b-4d3a-9a51-6d0f3b0b8a11";

describe("uploadDestination", () => {
  it("opens the review screen for a single document", () => {
    expect(uploadDestination(biz, "document", ["doc-1"])).toBe(`/app/b/${biz}/documents/doc-1`);
  });
  it("opens the invoice editor when the upload was an issued invoice", () => {
    expect(uploadDestination(biz, "invoice", ["doc-1"])).toBe(`/app/b/${biz}/invoices/new?from=doc-1`);
  });
  it("lands on the review queue after several files", () => {
    expect(uploadDestination(biz, "document", ["a", "b"])).toBe(`/app/b/${biz}/documents?status=needs_review`);
  });
});

describe("uploadStatusLabel", () => {
  it("names each stage, and counts a batch", () => {
    expect(uploadStatusLabel("preparing", 1, 1)).toBe("Preparing photo…");
    expect(uploadStatusLabel("uploading", 2, 3)).toBe("Uploading… (2 of 3)");
    expect(uploadStatusLabel("reading", 1, 1)).toBe("Reading the document… this takes a few seconds");
    expect(uploadStatusLabel("reading", 2, 4)).toBe("Reading the document… (2 of 4)");
  });
});

describe("withEarlierSaved", () => {
  it("mentions files already stored in the batch", () => {
    expect(withEarlierSaved("That file is too large.", 0)).toBe("That file is too large.");
    expect(withEarlierSaved("That file is too large.", 1)).toBe("That file is too large. The earlier file was saved.");
    expect(withEarlierSaved("That file is too large.", 2)).toBe("That file is too large. The earlier files were saved.");
  });
});
