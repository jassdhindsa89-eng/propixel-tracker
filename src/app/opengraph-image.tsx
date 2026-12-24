import { ImageResponse } from "next/og";
import { PRODUCT_DESCRIPTION, PRODUCT_NAME, PRODUCT_URL } from "@/lib/brand";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const alt = `${PRODUCT_NAME} — ${PRODUCT_DESCRIPTION}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpenGraphImage() {
  const logo = await readFile(join(process.cwd(), "public/brand/ledgerroll-horizontal-light.png"));
  const logoSrc = `data:image/png;base64,${logo.toString("base64")}`;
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
        <img src={logoSrc} alt={PRODUCT_NAME} width={454} height={118} />
        <div style={{ marginTop: 36, fontSize: 32, color: "#475569", maxWidth: 860 }}>{PRODUCT_DESCRIPTION}</div>
        <div style={{ marginTop: 48, fontSize: 24, color: "#0369a1" }}>{PRODUCT_URL.replace("https://", "")}</div>
      </div>
    ),
    { ...size },
  );
}
