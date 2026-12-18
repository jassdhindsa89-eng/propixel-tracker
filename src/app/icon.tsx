import { ImageResponse } from "next/og";
import { LedgerMark } from "@/lib/brand-mark";

export const size = { width: 32, height: 32 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(<LedgerMark box={32} />, { ...size });
}
