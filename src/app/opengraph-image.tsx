import { ImageResponse } from "next/og";
import { PRODUCT_DESCRIPTION, PRODUCT_NAME, PRODUCT_URL } from "@/lib/brand";
import { LedgerMark } from "@/lib/brand-mark";

export const alt = `${PRODUCT_NAME} — ${PRODUCT_DESCRIPTION}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          background: "#f8fafc",
          padding: 80,
        }}
      >
        <div style={{ display: "flex", alignItems: "center" }}>
          <LedgerMark box={88} />
          <div style={{ marginLeft: 28, fontSize: 72, fontWeight: 700, color: "#0f172a", letterSpacing: -1 }}>
            {PRODUCT_NAME}
          </div>
        </div>
        <div style={{ marginTop: 36, fontSize: 32, color: "#475569", maxWidth: 860 }}>{PRODUCT_DESCRIPTION}</div>
        <div style={{ marginTop: 48, fontSize: 24, color: "#0369a1" }}>{PRODUCT_URL.replace("https://", "")}</div>
      </div>
    ),
    { ...size },
  );
}
