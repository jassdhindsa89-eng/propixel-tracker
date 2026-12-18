"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { isoDate, moneyField, type ConfirmedDocument } from "@/lib/documents";
import { ClientInput, InvoiceInput } from "@/lib/invoices";
import { loadInvoiceDoc, longDate, payInvoiceOf, pdfFileName } from "@/lib/invoice-doc";
import { closePayLinks, ensurePayLink, syncStripePayments } from "@/lib/stripe-pay";
import { invoicePdf } from "@/lib/pdf/invoice-pdf";
import { sentWithProduct } from "@/lib/brand";
import { escapeHtml, senderFor, sendEmail } from "@/lib/email";
import { money } from "@/lib/format";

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

export async function setInvoiceStatus(businessId: string, invoiceId: string, action: "send" | "void" | "delete"): Promise<{ error?: string } | void> {
  if (!Id.safeParse(businessId).success || !Id.safeParse(invoiceId).success || !["send", "void", "delete"].includes(action)) return;
  const { supabase } = await requireUser();
  // Record any card payment already taken and switch the pay link off
  // while the invoice can still accept a payment. If a link is still
  // active afterwards, leave the invoice sent so the next try can finish it.
  if (action === "void" && !(await closePayLinks(supabase, businessId, invoiceId))) {
    return { error: "The online payment link is still active, so the invoice was not voided. Please try again." };
  }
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

/** Emails a business can send per day, to limit damage from a stolen login. */
const DAILY_EMAILS = 50;

const emailList = (max: number) =>
  z
    .string()
    .transform((s) => s.split(/[,;\s]+/).map((e) => e.trim()).filter(Boolean))
    .pipe(z.array(z.email("Check the email addresses.").max(200)).max(max, `At most ${max} addresses.`));
const EmailForm = z.object({
  to: emailList(5).refine((a) => a.length > 0, "Enter the client's email."),
  cc: emailList(5),
  subject: z.string().trim().min(1, "Enter a subject.").max(200),
  message: z.string().trim().max(4000),
});

const SENDER_ERRORS = {
  not_configured: "Email sending isn't set up yet.",
  no_email: "Add your business email in Business details first. Invoices are sent from that address.",
  unverified: "Your email domain isn't verified for sending yet, so invoices can't be sent from your address.",
} as const;

/** Emails the invoice PDF to the client from the business's own address, then marks a draft as sent. */
export async function sendInvoiceEmail(businessId: string, invoiceId: string, _prev: FormState, form: FormData): Promise<FormState> {
  if (!Id.safeParse(businessId).success || !Id.safeParse(invoiceId).success) return { error: "Not found." };
  const { supabase, userId } = await requireUser();
  const parsed = EmailForm.safeParse({
    to: String(form.get("to") ?? ""), cc: String(form.get("cc") ?? ""),
    subject: String(form.get("subject") ?? ""), message: String(form.get("message") ?? ""),
  });
  if (!parsed.success) return { error: "Some fields need fixing.", fieldErrors: issuesToFields(parsed.error.issues) };
  const v = parsed.data;

  const doc = await loadInvoiceDoc(supabase, businessId, invoiceId);
  if (!doc) return { error: "Not found." };
  if (doc.invoice.status === "void") return { error: "A void invoice can't be sent." };
  const sender = senderFor(doc.business.name, doc.business.email);
  if (!sender.ok) return { error: SENDER_ERRORS[sender.reason] };

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count } = await supabase.from("invoice_emails").select("id", { count: "exact", head: true }).eq("business_id", businessId).gte("created_at", since);
  if ((count ?? 0) >= DAILY_EMAILS) return { error: `This business has sent ${DAILY_EMAILS} emails today. Try again tomorrow.` };

  doc.payUrl = await ensurePayLink(supabase, businessId, payInvoiceOf(doc), { sending: true });
  const pdf = await invoicePdf(doc);
  const i = doc.invoice;
  const brand = doc.business.brand_color || "#0f2f5f";
  const summary = [`Invoice: ${i.number}`, `Amount due: ${money(Math.max(i.balance, 0))}`, `Due: ${longDate(i.due_date)}`];
  const credit = sentWithProduct();
  const text = [v.message, "", ...summary, ...(doc.payUrl ? ["", `Pay online by card: ${doc.payUrl}`] : []), "", "The invoice is attached as a PDF.", "", credit.text].join("\n").trim();
  const html =
    `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#0f172a">` +
    (v.message ? `<p>${escapeHtml(v.message).replace(/\n/g, "<br>")}</p>` : "") +
    `<table style="border-collapse:collapse;margin:16px 0">` +
    summary.map((l) => { const [k, ...r] = l.split(": "); return `<tr><td style="padding:2px 16px 2px 0;color:#475569">${escapeHtml(k!)}</td><td style="padding:2px 0;font-weight:bold">${escapeHtml(r.join(": "))}</td></tr>`; }).join("") +
    `</table>` +
    (doc.payUrl
      ? `<p style="margin:20px 0"><a href="${escapeHtml(doc.payUrl)}" style="background:${brand};color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:6px;display:inline-block">Pay ${escapeHtml(money(Math.max(i.balance, 0)))} online</a></p>`
      : "") +
    `<p style="color:#475569">The invoice is attached as a PDF.</p>` +
    credit.html +
    `</div>`;

  const sent = await sendEmail({
    from: sender.from, to: v.to, cc: v.cc, replyTo: doc.business.email.trim(), subject: v.subject, text, html,
    attachment: { filename: pdfFileName(doc), content: pdf },
  });
  if (!sent.ok) return { error: "The email service didn't accept the message. Nothing was sent; please try again." };

  await supabase.from("invoice_emails").insert({
    business_id: businessId, invoice_id: invoiceId, sent_to: v.to.join(", "), cc: v.cc.join(", "),
    subject: v.subject, provider_id: sent.id.slice(0, 100), created_by: userId,
  });
  if (i.status === "draft") await supabase.rpc("set_invoice_status", { p_invoice_id: invoiceId, p_action: "send" });
  refresh(businessId);
  revalidatePath(`/app/b/${businessId}/invoices/${invoiceId}`);
  return { ok: Date.now() };
}

/** Makes (or finds) the invoice's online payment link. */
export async function makePayLink(businessId: string, invoiceId: string): Promise<void> {
  if (!Id.safeParse(businessId).success || !Id.safeParse(invoiceId).success) return;
  const { supabase } = await requireUser();
  const doc = await loadInvoiceDoc(supabase, businessId, invoiceId);
  if (doc) await ensurePayLink(supabase, businessId, payInvoiceOf(doc));
  revalidatePath(`/app/b/${businessId}/invoices/${invoiceId}`);
}

/** Asks Stripe for card payments on this invoice's link and records any new ones. */
export async function checkStripePayments(businessId: string, invoiceId: string): Promise<void> {
  if (!Id.safeParse(businessId).success || !Id.safeParse(invoiceId).success) return;
  const { supabase } = await requireUser();
  if ((await syncStripePayments(supabase, businessId, [invoiceId])) > 0) refresh(businessId);
  revalidatePath(`/app/b/${businessId}/invoices/${invoiceId}`);
}
