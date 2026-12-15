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
