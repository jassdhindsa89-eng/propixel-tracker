export const money = (cents: number | null | undefined, currency = "CAD") =>
  cents === null || cents === undefined
    ? ""
    : new Intl.NumberFormat("en-CA", { style: "currency", currency }).format(cents / 100);
