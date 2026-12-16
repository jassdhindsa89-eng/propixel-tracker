"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { readTemplate } from "@/lib/ai/read-template";
import { DAILY_AI_READS, sniffMime } from "@/lib/documents";
import { InvoiceDesign, designFromReading } from "@/lib/invoice-design";

export type DesignState = { error?: string; ok?: number };
const MAX_TEMPLATE_BYTES = 3 * 1024 * 1024;

export async function saveDesign(businessId: string, _prev: DesignState, form: FormData): Promise<DesignState> {
  if (!z.uuid().safeParse(businessId).success) return { error: "Not found." };
  const { supabase } = await requireUser();
  const parsed = InvoiceDesign.safeParse(Object.fromEntries(Object.keys(InvoiceDesign.shape).map((k) => [k, String(form.get(k) ?? "")])));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  // businesses_update policy: owners only.
  const { data, error } = await supabase.from("businesses").update(parsed.data).eq("id", businessId).select("id");
  if (error) return { error: "Could not save." };
  if (!data?.length) return { error: "Only the business owner can change the invoice design." };
  revalidatePath(`/app/b/${businessId}`, "layout");
  return { ok: Date.now() };
}

export type TemplateState = { error?: string; values?: Partial<InvoiceDesign> };

/** Reads an uploaded template with AI and returns suggested values. Nothing is saved. */
export async function readTemplateAction(businessId: string, form: FormData): Promise<TemplateState> {
  if (!z.uuid().safeParse(businessId).success) return { error: "Not found." };
  const { supabase, userId } = await requireUser();
  const file = form.get("template");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose your template file." };
  if (file.size > MAX_TEMPLATE_BYTES) return { error: "That file is over 3 MB. Try a smaller PDF or image." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniffMime(bytes);
  if (!mime) return { error: "Upload a PDF, PNG, JPEG or WebP file." };

  const { data: biz } = await supabase.from("businesses").select("ai_enabled").eq("id", businessId).single();
  if (!biz) return { error: "Not found." };
  if (!biz.ai_enabled) return { error: "AI reading is turned off for this business. Fill in the fields yourself." };
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count } = await supabase.from("ai_usage").select("id", { count: "exact", head: true }).eq("business_id", businessId).gte("created_at", since);
  if ((count ?? 0) >= DAILY_AI_READS) return { error: `This business has used its ${DAILY_AI_READS} AI reads for today.` };

  const result = await readTemplate(bytes, mime);
  if (result.inputTokens > 0 || result.ok) {
    await supabase.from("ai_usage").insert({
      business_id: businessId, model: result.model.slice(0, 80), input_tokens: result.inputTokens, output_tokens: result.outputTokens, created_by: userId,
    });
  }
  if (!result.ok) {
    return { error: result.reason === "not_configured" ? "AI reading isn't set up on this server." : "Could not read the template. Fill in the fields yourself, or try again." };
  }
  return { values: designFromReading(result.data) };
}
