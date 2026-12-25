export const money = (cents: number | null | undefined, currency = "CAD") =>
  cents === null || cents === undefined
    ? ""
    : new Intl.NumberFormat("en-CA", { style: "currency", currency }).format(cents / 100);

/** "1.5 MB", in thousands, as phones and Macs show it. */
export function fileSize(bytes: number): string {
  if (bytes < 1000) return `${bytes} ${bytes === 1 ? "byte" : "bytes"}`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = bytes / 1000;
  let i = 0;
  while (v >= 999.5 && i < units.length - 1) { v /= 1000; i += 1; }
  return `${v < 10 ? Math.round(v * 10) / 10 : Math.round(v)} ${units[i]}`;
}
