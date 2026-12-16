"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { isoDate, moneyField } from "@/lib/documents";
import { ClientInput, InvoiceInput } from "@/lib/invoices";

const Id = z.uuid();
export type FormState = { error?: string; fieldErrors?: Record<string, string>; ok?: number; id?: string };

const issuesToFields = (issues: z.core.$ZodIssue[]) => {
  const out: Record<string, string> = {};
  for (const i of issues) out[i.path.join(".")] ??= i.message;
  return out;
};
function refresh(businessId: string) {
  for (const p of ["", "/invoices", "/clients", "/reports"]) revalidatePath(`/app/b/${businessId}${p}`);
}

export async function saveClient(businessId: string, clientId: string | null, _prev: FormState, form: FormData): Promise<FormState> {
  if (!Id.safeParse(businessId).success || (clientId && !Id.safeParse(clientId).success)) return { error: "Not found." };
  const { supabase } = await requireUser();
  const parsed = ClientInput.safeParse({
    name: String(form.get("name") ?? ""), email: String(form.get("email") ?? "").trim(), address: String(form.get("address") ?? ""),
    province: String(form.get("province") ?? ""), notes: String(form.get("notes") ?? ""),
  });
  if (!parsed.success) return { error: "Some fields need fixing.", fieldErrors: issuesToFields(parsed.error.issues) };
  const row = { ...parsed.data, province: parsed.data.province || null };
  const q = clientId
    ? supabase.from("clients").update(row).eq("id", clientId).eq("business_id", businessId).select("id").single()
    : supabase.from("clients").insert({ ...row, business_id: businessId }).select("id").single();
  const { data, error } = await q;
  if (error || !data) return { error: "Could not save the client." };
  refresh(businessId);
  return { ok: Date.now(), id: data.id };
}

export async function deleteClient(businessId: string, clientId: string): Promise<void> {
  if (!Id.safeParse(businessId).success || !Id.safeParse(clientId).success) return;
  const { supabase } = await requireUser();
  // Fails (foreign key) if the client has invoices, which keeps the records whole.
  await supabase.from("clients").delete().eq("id", clientId).eq("business_id", businessId);
  refresh(businessId);
}

/** Invoice form arrives as JSON from the editor; validated here like any form. */
export async function saveInvoice(businessId: string, invoiceId: string | null, input: unknown): Promise<FormState> {
  if (!Id.safeParse(businessId).success || (invoiceId && !Id.safeParse(invoiceId).success)) return { error: "Not found." };
  const { supabase } = await requireUser();
  const parsed = InvoiceInput.safeParse(input);
  if (!parsed.success) return { error: "Some fields need fixing.", fieldErrors: issuesToFields(parsed.error.issues) };
  const v = parsed.data;
  const { data, error } = await supabase.rpc("save_invoice", {
    p_business_id: businessId,
    p_invoice_id: invoiceId,
    p_client_id: v.client_id,
    p_invoice_number: v.invoice_number,
    p_issue_date: v.issue_date,
    p_due_date: v.due_date,
    p_notes: v.notes,
    p_lines: v.lines.map((l) => ({ description: l.description, quantity: l.quantity, unit_price_cents: l.unit_price_cents, pst_applies: l.pst_applies })),
  });
  if (error) {
    if (error.code === "23505") return { error: "That invoice number is already used.", fieldErrors: { invoice_number: "Already used." } };
    if (error.code === "42501") return { error: "Only draft invoices can be edited." };
    return { error: "Could not save the invoice." };
  }
  refresh(businessId);
  return { ok: Date.now(), id: data as string };
}

export async function setInvoiceStatus(businessId: string, invoiceId: string, action: "send" | "void" | "delete"): Promise<void> {
  if (!Id.safeParse(businessId).success || !Id.safeParse(invoiceId).success || !["send", "void", "delete"].includes(action)) return;
  const { supabase } = await requireUser();
  await supabase.rpc("set_invoice_status", { p_invoice_id: invoiceId, p_action: action });
  refresh(businessId);
  if (action === "delete") redirect(`/app/b/${businessId}/invoices`);
  revalidatePath(`/app/b/${businessId}/invoices/${invoiceId}`);
}

const Payment = z.object({
  paid_on: isoDate,
  amount_cents: moneyField.refine((c) => c !== null && c > 0, "Enter the amount received."),
  method: z.string().trim().max(60),
  note: z.string().trim().max(200),
});
export async function recordPayment(businessId: string, invoiceId: string, _prev: FormState, form: FormData): Promise<FormState> {
  if (!Id.safeParse(businessId).success || !Id.safeParse(invoiceId).success) return { error: "Not found." };
  const { supabase, userId } = await requireUser();
  const parsed = Payment.safeParse({
    paid_on: String(form.get("paid_on") ?? ""), amount_cents: String(form.get("amount_cents") ?? ""),
    method: String(form.get("method") ?? ""), note: String(form.get("note") ?? ""),
  });
  if (!parsed.success) return { error: "Some fields need fixing.", fieldErrors: issuesToFields(parsed.error.issues) };
  const { error } = await supabase.from("invoice_payments").insert({ ...parsed.data, business_id: businessId, invoice_id: invoiceId, created_by: userId });
  if (error) return { error: "Could not record the payment. Only sent invoices take payments." };
  refresh(businessId);
  revalidatePath(`/app/b/${businessId}/invoices/${invoiceId}`);
  return { ok: Date.now() };
}

export async function deletePayment(businessId: string, invoiceId: string, paymentId: string): Promise<void> {
  if (![businessId, invoiceId, paymentId].every((x) => Id.safeParse(x).success)) return;
  const { supabase } = await requireUser();
  await supabase.from("invoice_payments").delete().eq("id", paymentId).eq("business_id", businessId);
  refresh(businessId);
  revalidatePath(`/app/b/${businessId}/invoices/${invoiceId}`);
}
