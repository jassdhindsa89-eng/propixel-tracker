import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { TaxRate } from "@/lib/tax";

/** Clients and current tax rates (from public.tax_rates) for the invoice editor. */
export async function editorData(supabase: SupabaseClient, businessId: string, today: string) {
  const [{ data: clients }, { data: rates }] = await Promise.all([
    supabase.from("clients").select("id, name, province").eq("business_id", businessId).order("name"),
    supabase.from("tax_rates").select("province, effective_from, gst, hst, pst, qst").lte("effective_from", today).order("effective_from"),
  ]);
  const byProvince: Record<string, TaxRate> = {};
  for (const r of rates ?? []) byProvince[r.province] = { gst: +r.gst, hst: +r.hst, pst: +r.pst, qst: +r.qst };
  return { clients: clients ?? [], rates: byProvince };
}
