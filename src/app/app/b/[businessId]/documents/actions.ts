"use server";
import { createHash } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { todayIn } from "@/lib/business";
import { readDocument } from "@/lib/ai/read-document";
import {
  CONFIRM_FIELDS,
  ConfirmedDocument,
  DAILY_AI_READS,
  DOCUMENT_TYPES,
  NewDocument,
  sniffMime,
  type DocumentMime,
} from "@/lib/documents";

const Id = z.uuid();

export type StartUpload = { ok: true; documentId: string; path: string } | { ok: false; error: string };

/** Step 1 of an upload: create the document row the file will belong to. */
export async function startUpload(input: unknown): Promise<StartUpload> {
  const { supabase } = await requireUser();
  const parsed = NewDocument.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "That file can't be uploaded." };
  const d = parsed.data;
  const { data, error } = await supabase
    .from("documents")
    .insert({ business_id: d.businessId, file_name: d.fileName, mime_type: d.mimeType, size_bytes: d.sizeBytes })
    .select("id, storage_path")
    .single();
  if (error || !data) return { ok: false, error: "Could not start the upload." };
  return { ok: true, documentId: data.id, path: data.storage_path };
}

const READ_ERRORS: Record<string, string> = {
  refused: "The AI couldn't read this document. Please enter the details yourself.",
  truncated: "The AI's answer was cut short. Check every field.",
  unreadable: "The AI couldn't make sense of this document. Please enter the details yourself.",
  not_configured: "AI reading isn't set up yet. Please enter the details yourself.",
  api_error: "The AI service didn't respond. Please enter the details yourself, or try again later.",
  disabled: "AI reading is off for this business. Please enter the details yourself.",
  limit: `This business has used its ${DAILY_AI_READS} AI reads for today. Please enter the details yourself.`,
};

export type ReadState = { ok: true } | { ok: false; error: string };

/** Step 3 of an upload (after the browser sent the file): check it and read it. */
export async function readUploadedDocument(documentId: string, expect?: "sales_invoice"): Promise<ReadState> {
  const { supabase, userId } = await requireUser();
  if (!Id.safeParse(documentId).success) return { ok: false, error: "Document not found." };
  if (expect !== undefined && expect !== "sales_invoice") return { ok: false, error: "Document not found." };

  const { data: doc } = await supabase
    .from("documents")
    .select("id, business_id, storage_path, mime_type, size_bytes, status, businesses(name, province, ai_enabled)")
    .eq("id", documentId)
    .single();
  if (!doc) return { ok: false, error: "Document not found." };
  if (doc.status !== "uploaded") return { ok: true };
  const biz = Array.isArray(doc.businesses) ? doc.businesses[0] : doc.businesses;
  if (!biz) return { ok: false, error: "Document not found." };

  const fail = async (message: string) => {
    await supabase.storage.from("documents").remove([doc.storage_path]);
    await supabase.from("documents").update({ status: "failed", error: message }).eq("id", doc.id);
    return { ok: false as const, error: message };
  };

  // Check the file that actually arrived, not what the browser claimed.
  const { data: blob, error: dlError } = await supabase.storage.from("documents").download(doc.storage_path);
  if (dlError || !blob) return fail("The file didn't arrive. Please try uploading it again.");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const mime = doc.mime_type as DocumentMime;
  if (bytes.byteLength > DOCUMENT_TYPES[mime].maxBytes) return fail("That file is too large.");
  if (sniffMime(bytes) !== mime) return fail("That file isn't a real PDF or image. Please upload the original.");

  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const today = todayIn(biz.province);

  let extracted = null;
  let reason: string | null = null;
  if (!biz.ai_enabled) {
    reason = "disabled";
  } else {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { count } = await supabase
      .from("ai_usage")
      .select("id", { count: "exact", head: true })
      .eq("business_id", doc.business_id)
      .gte("created_at", since);
    if ((count ?? 0) >= DAILY_AI_READS) {
      reason = "limit";
    } else {
      const { data: rate } = await supabase.rpc("tax_rate_on", { p_province: biz.province, p_date: today }).single<{
        gst: number; hst: number; pst: number; qst: number;
      }>();
      const result = await readDocument(
        bytes,
        mime,
        {
          businessName: biz.name,
          province: biz.province,
          rates: { gst: Number(rate?.gst ?? 0), hst: Number(rate?.hst ?? 0), pst: Number(rate?.pst ?? 0), qst: Number(rate?.qst ?? 0) },
        },
        today,
        expect,
      );
      if (result.inputTokens > 0 || result.ok) {
        await supabase.from("ai_usage").insert({
          business_id: doc.business_id,
          document_id: doc.id,
          model: result.model.slice(0, 80),
          input_tokens: result.inputTokens,
          output_tokens: result.outputTokens,
          created_by: userId,
        });
      }
      if (result.ok) extracted = result.data;
      else reason = result.reason;
    }
  }

  const { error } = await supabase
    .from("documents")
    .update({ status: "needs_review", sha256, extracted, error: reason ? READ_ERRORS[reason] : null })
    .eq("id", doc.id);
  if (error) return { ok: false, error: "Could not save what was read." };
  return { ok: true };
}

export type ConfirmState = { error?: string; fieldErrors?: Partial<Record<string, string>> };

export async function confirmDocument(documentId: string, _prev: ConfirmState, form: FormData): Promise<ConfirmState> {
  const { supabase } = await requireUser();
  if (!Id.safeParse(documentId).success) return { error: "Document not found." };
  const raw = Object.fromEntries(CONFIRM_FIELDS.map((k) => [k, String(form.get(k) ?? "")]));
  const parsed = ConfirmedDocument.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "");
      fieldErrors[key] ??= issue.message;
    }
    return { error: "Some fields need fixing.", fieldErrors };
  }
  const { data, error } = await supabase
    .from("documents")
    .update({ status: "confirmed", confirmed: parsed.data })
    .eq("id", documentId)
    .in("status", ["needs_review", "confirmed"])
    .select("business_id")
    .single();
  if (error || !data) return { error: "Could not save. The document may have been removed." };
  for (const p of ["", "/documents", "/expenses", "/reports"]) revalidatePath(`/app/b/${data.business_id}${p}`);
  redirect(`/app/b/${data.business_id}/documents`);
}

/** Cancel from the upload box: removes the file and its row, before or while it is read. */
export async function cancelUpload(documentId: string): Promise<void> {
  const { supabase } = await requireUser();
  if (!Id.safeParse(documentId).success) return;
  const { data: doc } = await supabase.from("documents").select("business_id, storage_path, status").eq("id", documentId).single();
  if (!doc || doc.status === "confirmed") return;
  await supabase.storage.from("documents").remove([doc.storage_path]);
  await supabase.from("documents").delete().eq("id", documentId);
  revalidatePath(`/app/b/${doc.business_id}/documents`);
}

export async function deleteDocument(documentId: string): Promise<void> {
  const { supabase } = await requireUser();
  if (!Id.safeParse(documentId).success) return;
  const { data: doc } = await supabase.from("documents").select("business_id, storage_path").eq("id", documentId).single();
  if (!doc) return;
  // File first: the storage policy needs the row to exist.
  await supabase.storage.from("documents").remove([doc.storage_path]);
  await supabase.from("documents").delete().eq("id", documentId);
  for (const p of ["", "/documents", "/expenses", "/reports"]) revalidatePath(`/app/b/${doc.business_id}${p}`);
  redirect(`/app/b/${doc.business_id}/documents`);
}
