import { ImageResponse } from "next/og";
import { LedgerMark } from "@/lib/brand-mark";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(<LedgerMark box={180} />, { ...size });
}
