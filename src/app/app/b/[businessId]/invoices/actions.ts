"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { isoDate, moneyField, type ConfirmedDocument } from "@/lib/documents";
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

/** Extras the editor may send with a new invoice (used when importing a PDF). */
const SaveExtras = z.object({
  new_client: ClientInput.nullable().default(null),
  mark_sent: z.boolean().default(false),
  source_document_id: z.uuid().nullable().default(null),
});
const PLACEHOLDER_ID = "00000000-0000-4000-8000-000000000000";

/** Invoice form arrives as JSON from the editor; validated here like any form. */
export async function saveInvoice(businessId: string, invoiceId: string | null, input: unknown): Promise<FormState> {
  if (!Id.safeParse(businessId).success || (invoiceId && !Id.safeParse(invoiceId).success)) return { error: "Not found." };
  const { supabase } = await requireUser();
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const extras = SaveExtras.safeParse({ new_client: raw.new_client ?? null, mark_sent: raw.mark_sent ?? false, source_document_id: raw.source_document_id ?? null });
  if (!extras.success) {
    const f = issuesToFields(extras.error.issues);
    return { error: "Some fields need fixing.", fieldErrors: Object.fromEntries(Object.entries(f).map(([k, m]) => [k.replace(/^new_client\./, "client."), m])) };
  }
  const { new_client, mark_sent, source_document_id } = invoiceId ? { new_client: null, mark_sent: false, source_document_id: null } : extras.data;
  // Check the invoice itself before creating anything, so a typo doesn't leave a stray client.
  const parsed = InvoiceInput.safeParse(new_client ? { ...raw, client_id: PLACEHOLDER_ID } : raw);
  if (!parsed.success) return { error: "Some fields need fixing.", fieldErrors: issuesToFields(parsed.error.issues) };
  const v = parsed.data;

  let createdClient: string | null = null;
  if (new_client) {
    // Reuse a client with exactly this name rather than making a duplicate.
    const { data: same } = await supabase.from("clients").select("id").eq("business_id", businessId).ilike("name", new_client.name.replace(/[\\%_]/g, "\\$&")).limit(1);
    if (same?.[0]) {
      v.client_id = same[0].id;
    } else {
      const { data: c, error: cErr } = await supabase
        .from("clients")
        .insert({ ...new_client, province: new_client.province || null, business_id: businessId })
        .select("id")
        .single();
      if (cErr || !c) return { error: "Could not add the client." };
      v.client_id = createdClient = c.id;
    }
  }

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
    if (createdClient) await supabase.from("clients").delete().eq("id", createdClient).eq("business_id", businessId);
    if (error.code === "23505") return { error: "That invoice number is already used.", fieldErrors: { invoice_number: "Already used." } };
    if (error.code === "42501") return { error: "Only draft invoices can be edited." };
    return { error: "Could not save the invoice." };
  }
  const id = data as string;
  if (mark_sent) await supabase.rpc("set_invoice_status", { p_invoice_id: id, p_action: "send" });
  if (source_document_id) await fileSourceDocument(supabase, businessId, source_document_id, id);
  refresh(businessId);
  if (source_document_id) for (const p of ["/documents", "/expenses"]) revalidatePath(`/app/b/${businessId}${p}`);
  return { ok: Date.now(), id };
}

/**
 * Marks the uploaded PDF as an invoice this business issued, so it is kept
 * with the invoice and never counted as an expense.
 */
async function fileSourceDocument(supabase: Awaited<ReturnType<typeof requireUser>>["supabase"], businessId: string, documentId: string, invoiceId: string) {
  const [{ data: inv }, { data: biz }] = await Promise.all([
    supabase.from("invoices").select("invoice_number, issue_date, due_date, subtotal_cents, gst_cents, hst_cents, pst_cents, qst_cents, total_cents, clients(name)").eq("id", invoiceId).single(),
    supabase.from("businesses").select("name, gst_number").eq("id", businessId).single(),
  ]);
  if (!inv || !biz) return;
  const client = Array.isArray(inv.clients) ? inv.clients[0] : inv.clients;
  const confirmed: ConfirmedDocument = {
    document_kind: "sales_invoice",
    vendor: String(biz.name).slice(0, 120),
    vendor_tax_number: String(biz.gst_number ?? "").slice(0, 40),
    document_number: inv.invoice_number,
    document_date: inv.issue_date,
    due_date: inv.due_date,
    description: `Invoice to ${client?.name ?? "client"}`.slice(0, 200),
    currency: "CAD",
    subtotal_cents: inv.subtotal_cents,
    gst_cents: inv.gst_cents,
    hst_cents: inv.hst_cents,
    pst_cents: inv.pst_cents,
    qst_cents: inv.qst_cents,
    tip_cents: null,
    total_cents: inv.total_cents,
    payment_method: "",
    category: "Other",
    notes: "Imported into Invoices.",
  };
  await supabase
    .from("documents")
    .update({ status: "confirmed", confirmed })
    .eq("id", documentId)
    .eq("business_id", businessId)
    .in("status", ["needs_review", "confirmed"]);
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
