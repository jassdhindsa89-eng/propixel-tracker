import { z } from "zod";

export const PROVINCES = [
  ["AB", "Alberta"], ["BC", "British Columbia"], ["MB", "Manitoba"], ["NB", "New Brunswick"],
  ["NL", "Newfoundland and Labrador"], ["NS", "Nova Scotia"], ["NT", "Northwest Territories"],
  ["NU", "Nunavut"], ["ON", "Ontario"], ["PE", "Prince Edward Island"], ["QC", "Quebec"],
  ["SK", "Saskatchewan"], ["YT", "Yukon"],
] as const;

export const BUSINESS_KINDS = [
  ["corporation", "Corporation (e.g. Ltd, Inc)"],
  ["sole_proprietor", "Sole proprietor (T2125)"],
  ["partnership", "Partnership"],
] as const;

type Code<T extends readonly (readonly [string, string])[]> = T[number][0];
const codes = <T extends readonly (readonly [string, string])[]>(list: T) =>
  list.map(([c]) => c) as unknown as [Code<T>, ...Code<T>[]];

export const NewBusiness = z.object({
  name: z.string().trim().min(1, "Enter a business name.").max(120),
  kind: z.enum(codes(BUSINESS_KINDS)),
  province: z.enum(codes(PROVINCES)),
});
export type NewBusiness = z.infer<typeof NewBusiness>;

/** Main time zone for each province or territory, for "today" on documents. */
const PROVINCE_TZ: Record<string, string> = {
  BC: "America/Vancouver", AB: "America/Edmonton", NT: "America/Edmonton", YT: "America/Whitehorse",
  SK: "America/Regina", MB: "America/Winnipeg", ON: "America/Toronto", QC: "America/Toronto",
  NU: "America/Toronto", NB: "America/Halifax", NS: "America/Halifax", PE: "America/Halifax",
  NL: "America/St_Johns",
};

/** Today's date (YYYY-MM-DD) where the business is. */
export function todayIn(province: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: PROVINCE_TZ[province] ?? "America/Toronto" }).format(now);
}
