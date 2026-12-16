"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";

export type SettingsState = { error?: string; ok?: number };
const Settings = z.object({
  name: z.string().trim().min(1, "Enter the business name.").max(120),
  address: z.string().trim().max(300),
  email: z.union([z.literal(""), z.email("Check the email address.").max(200)]),
  phone: z.string().trim().max(40),
  gst_number: z.string().trim().toUpperCase().transform((s) => s.replace(/\s+/g, "")).pipe(
    z.union([z.literal(""), z.string().regex(/^\d{9}(RT\d{4})?$/, "GST/HST number: 9 digits, optionally followed by RT0001.")]),
  ),
  pst_number: z.string().trim().max(40),
  qst_number: z.string().trim().max(40),
  payment_terms_days: z.coerce.number().int().min(0).max(365),
  invoice_footer: z.string().trim().max(1000),
});

export async function saveSettings(businessId: string, _prev: SettingsState, form: FormData): Promise<SettingsState> {
  if (!z.uuid().safeParse(businessId).success) return { error: "Not found." };
  const { supabase } = await requireUser();
  const parsed = Settings.safeParse(Object.fromEntries(Object.keys(Settings.shape).map((k) => [k, String(form.get(k) ?? "")])));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const d = parsed.data;
  // businesses_update policy: owners only.
  const { data, error } = await supabase
    .from("businesses")
    .update({ ...d, gst_number: d.gst_number ? d.gst_number.replace(/^(\d{9})(RT\d{4})?$/, (_m, a, b) => (b ? `${a} ${b.slice(0, 2)} ${b.slice(2)}` : a)) : null,
      pst_number: d.pst_number || null, qst_number: d.qst_number || null })
    .eq("id", businessId)
    .select("id");
  if (error) return { error: "Could not save." };
  if (!data?.length) return { error: "Only the business owner can change these details." };
  revalidatePath(`/app/b/${businessId}`, "layout");
  return { ok: Date.now() };
}
