import { DOCUMENT_TYPES } from "./documents";

/**
 * Phone cameras often hand back 4–12 MB photos. Shrink those in the browser
 * before upload so they stay under the photo limit and transfer quickly.
 * PDFs and other non-images are never opened or re-encoded.
 */
export const IMAGE_MAX_SIDE = 2400;
export const IMAGE_BYTES_BEFORE_COMPRESS = 1_500_000;
export const MIN_SIDE = 640;
export const JPEG_QUALITIES = [0.85, 0.72, 0.58] as const;

const IMAGE_EXT = /\.(jpe?g|png|webp|heic|heif|gif|bmp|tiff?)$/i;
const ALLOWED_IMAGE = new Set<string>(["image/jpeg", "image/png", "image/webp"]);

export type DecodedImage = {
  width: number;
  height: number;
  encodeJpeg: (maxSide: number, quality: number) => Promise<Blob | null>;
  close: () => void;
};

export type DecodeImage = (file: File) => Promise<DecodedImage | null>;

export type PrepareOptions = {
  /** Largest JPEG we will accept back. Defaults to the document photo limit. */
  maxBytes?: number;
  decode?: DecodeImage;
};

/** True for a camera photo or gallery image, including HEIC with an empty type. */
export function looksLikeImage(file: { type: string; name: string }): boolean {
  if (file.type === "application/pdf") return false;
  if (file.type.startsWith("image/")) return true;
  if (file.type === "" || file.type === "application/octet-stream") return IMAGE_EXT.test(file.name);
  return false;
}

export function isAllowedDocumentImage(type: string): boolean {
  return ALLOWED_IMAGE.has(type);
}

/**
 * Re-encode when the picture is larger than a phone upload should be, the
 * long side exceeds the reader’s comfort size, or the browser gave us a type
 * the server will not store (HEIC, for example).
 */
export function shouldNormalizeImage(file: { type: string; size: number; width: number; height: number }): boolean {
  if (!isAllowedDocumentImage(file.type)) return true;
  if (Math.max(file.width, file.height) > IMAGE_MAX_SIDE) return true;
  if (file.size > IMAGE_BYTES_BEFORE_COMPRESS) return true;
  return false;
}

/** Fit inside a square of maxSide without enlarging. */
export function fitWithin(width: number, height: number, maxSide: number): { width: number; height: number } {
  const long = Math.max(width, height, 1);
  const scale = long > maxSide ? maxSide / long : 1;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Highest quality first, then smaller sides, never enlarging past the original. */
export function compressionSteps(width: number, height: number): { maxSide: number; quality: number }[] {
  const long = Math.max(1, width, height);
  const sides: number[] = [];
  let side = Math.min(long, IMAGE_MAX_SIDE);
  for (;;) {
    sides.push(side);
    if (side <= MIN_SIDE) break;
    const next = Math.round(side * 0.75);
    if (next < MIN_SIDE) {
      sides.push(MIN_SIDE);
      break;
    }
    side = next;
  }
  return sides.flatMap((maxSide) => JPEG_QUALITIES.map((quality) => ({ maxSide, quality })));
}

/** Safe JPEG name. Strips the old extension and any path characters. */
export function jpegFileName(name: string): string {
  const trimmed = name.trim();
  const noExt = trimmed.replace(/\.[^./\\]+$/, "");
  const cleaned = (noExt || "photo").replace(/[\u0000-\u001f\\/]/g, "_").replace(/^\.+/, "").slice(0, 180);
  return `${cleaned || "photo"}.jpg`;
}

function toJpegFile(original: File, blob: Blob): File {
  return new File([blob], jpegFileName(original.name), { type: "image/jpeg", lastModified: original.lastModified });
}

async function decodeInBrowser(file: File): Promise<DecodedImage | null> {
  if (typeof document === "undefined" || typeof createImageBitmap !== "function") return null;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return null;
  }
  return {
    width: bitmap.width,
    height: bitmap.height,
    close: () => bitmap.close(),
    encodeJpeg: (maxSide, quality) => encodeBitmap(bitmap, maxSide, quality),
  };
}

function encodeBitmap(bitmap: ImageBitmap, maxSide: number, quality: number): Promise<Blob | null> {
  const { width, height } = fitWithin(bitmap.width, bitmap.height, maxSide);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve(null);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality));
}

/**
 * Returns a JPEG when the picture needs one, or the original file when it
 * does not. Decoding and encoding failures fall back to the original so a
 * flaky browser never blocks a PDF or a photo the server can already take.
 */
export async function prepareUploadFile(file: File, options: PrepareOptions = {}): Promise<File> {
  if (!looksLikeImage(file)) return file;
  const decode = options.decode ?? decodeInBrowser;
  let decoded: DecodedImage | null = null;
  try {
    decoded = await decode(file);
  } catch {
    return file;
  }
  if (!decoded) return file;
  try {
    if (!shouldNormalizeImage({ type: file.type, size: file.size, width: decoded.width, height: decoded.height })) return file;
    const limit = options.maxBytes ?? DOCUMENT_TYPES["image/jpeg"].maxBytes;
    const originalOk = isAllowedDocumentImage(file.type) && file.size > 0 && file.size <= limit;
    const overSide = Math.max(decoded.width, decoded.height) > IMAGE_MAX_SIDE;
    // Oversized pixels, a type the server rejects, or a file over the limit
    // should be replaced by the first JPEG that fits. A file that is only a
    // bit heavy stays as-is when recompressing would make it larger.
    const preferNew = !originalOk || overSide;
    let best: Blob | null = null;
    for (const step of compressionSteps(decoded.width, decoded.height)) {
      let blob: Blob | null = null;
      try {
        blob = await decoded.encodeJpeg(step.maxSide, step.quality);
      } catch {
        blob = null;
      }
      if (!blob || blob.size <= 0) continue;
      if (!best || blob.size < best.size) best = blob;
      if (blob.size <= limit && (preferNew || blob.size < file.size)) return toJpegFile(file, blob);
    }
    if (best && best.size <= limit && (preferNew || best.size < file.size)) return toJpegFile(file, best);
    return file;
  } finally {
    decoded.close();
  }
}
