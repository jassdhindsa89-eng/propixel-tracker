/** Reads ?year=YYYY, falling back to the given current year. */
export function pickYear(raw: string | string[] | undefined, current: string): string {
  return typeof raw === "string" && /^\d{4}$/.test(raw) && +raw >= 2000 && +raw <= 2100 ? raw : current;
}
