import { describe, expect, it, vi } from "vitest";
import { DOCUMENT_TYPES } from "./documents";
import {
  IMAGE_BYTES_BEFORE_COMPRESS,
  IMAGE_MAX_SIDE,
  compressionSteps,
  fitWithin,
  jpegFileName,
  looksLikeImage,
  prepareUploadFile,
  shouldNormalizeImage,
  type DecodedImage,
} from "./prepare-image";

function fileOf(type: string, size: number, name = "photo.jpg"): File {
  return new File([new Uint8Array(size)], name, { type });
}

function decoded(width: number, height: number, encode: DecodedImage["encodeJpeg"]): DecodedImage {
  return { width, height, encodeJpeg: encode, close: vi.fn() };
}

describe("looksLikeImage", () => {
  it("treats photos as images and leaves PDFs alone", () => {
    expect(looksLikeImage({ type: "image/jpeg", name: "a.jpg" })).toBe(true);
    expect(looksLikeImage({ type: "image/heic", name: "a.HEIC" })).toBe(true);
    expect(looksLikeImage({ type: "", name: "IMG_0001.heic" })).toBe(true);
    expect(looksLikeImage({ type: "application/octet-stream", name: "scan.png" })).toBe(true);
    expect(looksLikeImage({ type: "application/pdf", name: "invoice.pdf" })).toBe(false);
    expect(looksLikeImage({ type: "", name: "invoice.pdf" })).toBe(false);
    expect(looksLikeImage({ type: "text/csv", name: "rows.csv" })).toBe(false);
  });
});

describe("shouldNormalizeImage", () => {
  it("keeps a small allowed photo", () => {
    expect(shouldNormalizeImage({ type: "image/jpeg", size: 400_000, width: 1200, height: 1600 })).toBe(false);
    expect(shouldNormalizeImage({ type: "image/png", size: IMAGE_BYTES_BEFORE_COMPRESS, width: 800, height: 600 })).toBe(false);
  });
  it("shrinks oversized pixels, heavy files, and types the server will not store", () => {
    expect(shouldNormalizeImage({ type: "image/jpeg", size: 200_000, width: IMAGE_MAX_SIDE + 1, height: 1000 })).toBe(true);
    expect(shouldNormalizeImage({ type: "image/webp", size: IMAGE_BYTES_BEFORE_COMPRESS + 1, width: 800, height: 600 })).toBe(true);
    expect(shouldNormalizeImage({ type: "image/heic", size: 100_000, width: 800, height: 600 })).toBe(true);
    expect(shouldNormalizeImage({ type: "", size: 100_000, width: 800, height: 600 })).toBe(true);
  });
});

describe("fitWithin", () => {
  it("does not enlarge", () => {
    expect(fitWithin(800, 600, 2400)).toEqual({ width: 800, height: 600 });
  });
  it("caps the long side", () => {
    expect(fitWithin(4000, 3000, 2400)).toEqual({ width: 2400, height: 1800 });
    expect(fitWithin(3000, 4000, 2400)).toEqual({ width: 1800, height: 2400 });
  });
});

describe("compressionSteps", () => {
  it("starts at the highest quality and never upscales", () => {
    const wide = compressionSteps(4032, 3024);
    expect(wide[0]).toEqual({ maxSide: IMAGE_MAX_SIDE, quality: 0.85 });
    expect(wide.every((s) => s.maxSide <= IMAGE_MAX_SIDE)).toBe(true);
    expect(wide.at(-1)?.maxSide).toBe(640);
    const small = compressionSteps(500, 400);
    expect(small.every((s) => s.maxSide === 500)).toBe(true);
    expect(small.map((s) => s.quality)).toEqual([0.85, 0.72, 0.58]);
  });
});

describe("jpegFileName", () => {
  it("swaps the extension and strips paths", () => {
    expect(jpegFileName("IMG_0001.HEIC")).toBe("IMG_0001.jpg");
    expect(jpegFileName("already.jpg")).toBe("already.jpg");
    expect(jpegFileName("a.b.png")).toBe("a.b.jpg");
    const unsafe = jpegFileName("../../etc/passwd.png");
    expect(unsafe.endsWith(".jpg")).toBe(true);
    expect(unsafe).not.toMatch(/[/\\]/);
    expect(jpegFileName("")).toBe("photo.jpg");
    expect(jpegFileName("   ")).toBe("photo.jpg");
  });
});

describe("prepareUploadFile", () => {
  it("does not decode PDFs or other non-images", async () => {
    const decode = vi.fn();
    const pdf = fileOf("application/pdf", 20, "inv.pdf");
    const csv = fileOf("text/csv", 20, "rows.csv");
    expect(await prepareUploadFile(pdf, { decode })).toBe(pdf);
    expect(await prepareUploadFile(csv, { decode })).toBe(csv);
    expect(decode).not.toHaveBeenCalled();
  });

  it("keeps a small JPEG and still closes the decoder", async () => {
    const close = vi.fn();
    const encodeJpeg = vi.fn();
    const original = fileOf("image/jpeg", 200_000, "small.jpg");
    const out = await prepareUploadFile(original, {
      decode: async () => ({ width: 800, height: 600, encodeJpeg, close }),
    });
    expect(out).toBe(original);
    expect(encodeJpeg).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledOnce();
  });

  it("turns a 12 MB phone photo into a JPEG under the 5 MB limit", async () => {
    const original = fileOf("image/jpeg", 12 * 1024 * 1024, "phone.jpg");
    const out = await prepareUploadFile(original, {
      decode: async () => decoded(4032, 3024, async (maxSide, quality) => {
        const size = maxSide >= IMAGE_MAX_SIDE && quality >= 0.8 ? 6 * 1024 * 1024 : 900_000;
        return new Blob([new Uint8Array(size)], { type: "image/jpeg" });
      }),
    });
    expect(out).not.toBe(original);
    expect(out.type).toBe("image/jpeg");
    expect(out.name).toBe("phone.jpg");
    expect(out.size).toBe(900_000);
    expect(out.size).toBeLessThanOrEqual(DOCUMENT_TYPES["image/jpeg"].maxBytes);
  });

  it("converts HEIC and a photo with an empty type", async () => {
    const encode = async () => new Blob([new Uint8Array(80_000)], { type: "image/jpeg" });
    const heic = fileOf("image/heic", 4 * 1024 * 1024, "IMG.HEIC");
    const blank = fileOf("", 3 * 1024 * 1024, "receipt.heic");
    const a = await prepareUploadFile(heic, { decode: async () => decoded(3000, 2000, encode) });
    const b = await prepareUploadFile(blank, { decode: async () => decoded(2000, 1500, encode) });
    expect(a.type).toBe("image/jpeg");
    expect(a.name).toBe("IMG.jpg");
    expect(b.type).toBe("image/jpeg");
    expect(b.name).toBe("receipt.jpg");
  });

  it("downscales a wide photo even when the file is already under the byte limit", async () => {
    const original = fileOf("image/jpeg", 2 * 1024 * 1024, "wide.jpg");
    const out = await prepareUploadFile(original, {
      decode: async () => decoded(5000, 2000, async () => new Blob([new Uint8Array(1_800_000)])),
    });
    expect(out.type).toBe("image/jpeg");
    expect(out.size).toBe(1_800_000);
  });

  it("keeps the original when recompressing a modest photo would make it larger", async () => {
    const original = fileOf("image/png", IMAGE_BYTES_BEFORE_COMPRESS + 50_000, "scan.png");
    const out = await prepareUploadFile(original, {
      decode: async () => decoded(1000, 800, async () => new Blob([new Uint8Array(original.size + 10_000)])),
    });
    expect(out).toBe(original);
  });

  it("falls back to the original when decoding or encoding fails", async () => {
    const original = fileOf("image/jpeg", 8 * 1024 * 1024, "fail.jpg");
    expect(await prepareUploadFile(original, { decode: async () => null })).toBe(original);
    expect(await prepareUploadFile(original, { decode: async () => { throw new Error("boom"); } })).toBe(original);
    const encoded = await prepareUploadFile(original, {
      decode: async () => decoded(4000, 3000, async () => { throw new Error("encode"); }),
    });
    expect(encoded).toBe(original);
    const empty = await prepareUploadFile(original, {
      decode: async () => decoded(4000, 3000, async () => new Blob([])),
    });
    expect(empty).toBe(original);
  });

  it("honours a tighter size limit, such as an invoice template", async () => {
    const original = fileOf("image/jpeg", 4 * 1024 * 1024, "template.jpg");
    const limit = 3 * 1024 * 1024;
    const out = await prepareUploadFile(original, {
      maxBytes: limit,
      decode: async () => decoded(2400, 1800, async (_maxSide, quality) => {
        const size = quality >= 0.8 ? 3_500_000 : 1_200_000;
        return new Blob([new Uint8Array(size)]);
      }),
    });
    expect(out.size).toBe(1_200_000);
    expect(out.size).toBeLessThanOrEqual(limit);
  });
});
