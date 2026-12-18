import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { loadBusiness } from "@/lib/page-business";
import { invoiceState } from "@/lib/invoices";
import { money } from "@/lib/format";
import { PROVINCES } from "@/lib/business";
import { StatusBadge } from "../status-badge";
import { InvoiceActions, PaymentForm, PrintButton, SendInvoice } from "./invoice-actions";
import { senderFor } from "@/lib/email";
import { longDate } from "@/lib/invoice-doc";
import { checkStripePayments, deletePayment, makePayLink } from "../actions";
import { stripeEnabledFor, syncStripePayments } from "@/lib/stripe-pay";

type Params = PageProps<"/app/b/[businessId]/invoices/[invoiceId]">["params"];

async function Invoice({ params }: { params: Params }) {
  const { businessId, invoiceId } = await params;
  if (!z.uuid().safeParse(invoiceId).success) notFound();
  const { supabase, biz, today } = await loadBusiness(businessId, "id, name, province, address, email, phone, gst_number, pst_number, qst_number, invoice_footer");
  // Pick up card payments made through Stripe since the last look.
  const stripeOn = stripeEnabledFor(businessId);
  if (stripeOn) await syncStripePayments(supabase, businessId, [invoiceId]);
  const { data: inv } = await supabase
    .from("invoices")
    .select("*, clients(name, email, address), invoice_lines(id, position, description, quantity, unit_price_cents, pst_applies, amount_cents), invoice_payments(id, paid_on, amount_cents, method, note)")
    .eq("id", invoiceId).eq("business_id", businessId).single();
  if (!inv) notFound();
  // The PDF this invoice was imported from, if any.
  const { data: original } = await supabase.from("documents").select("id").eq("business_id", businessId).eq("status", "confirmed")
    .eq("confirmed->>document_kind", "sales_invoice").eq("confirmed->>document_number", inv.invoice_number).limit(1).maybeSingle();
  const client = Array.isArray(inv.clients) ? inv.clients[0] : inv.clients;
  const lines = [...(inv.invoice_lines ?? [])].sort((a, b) => a.position - b.position);
  const payments = [...(inv.invoice_payments ?? [])].sort((a, b) => (a.paid_on < b.paid_on ? -1 : 1));
  const paid = payments.reduce((s, p) => s + p.amount_cents, 0);
  const balance = inv.total_cents - paid;
  const state = invoiceState(inv.status, balance, inv.due_date, today);
  const provName = PROVINCES.find(([c]) => c === inv.province)?.[1] ?? inv.province;
  const pstLabel = inv.qst_cents > 0 ? "QST" : "PST";
  const b = biz as Record<string, string>;
  const { data: payLink } = stripeOn
    ? await supabase.from("invoice_pay_links").select("url, amount_cents").eq("business_id", businessId).eq("invoice_id", invoiceId).eq("active", true)
      .order("created_at", { ascending: false }).limit(1).maybeSingle()
    : { data: null };
  const { data: emails } = await supabase.from("invoice_emails").select("id, sent_to, created_at").eq("invoice_id", invoiceId).eq("business_id", businessId)
    .order("created_at", { ascending: false }).limit(20);
  const sender = senderFor(biz.name, b.email ?? "");
  const blocked = sender.ok ? null
    : sender.reason === "not_configured" ? "Email sending isn't set up yet."
    : sender.reason === "no_email" ? "Add your business email in Business details first. Invoices are sent from that address."
    : `Invoices are sent from your own address, ${b.email}, and the domain ${sender.domain} isn't verified for sending yet.`;
  const firstName = (client?.name ?? "").trim();
  const sendDefaults = {
    to: client?.email ?? "",
    from: sender.ok ? sender.from.replace(/"/g, "") : "",
    subject: `Invoice ${inv.invoice_number} from ${biz.name}`,
    message: `Hello${firstName ? " " + firstName : ""},\n\nPlease find attached invoice ${inv.invoice_number} for ${money(Math.max(balance, 0))}, due ${longDate(inv.due_date)}.\n\nThank you,\n${biz.name}`,
  };

  return (
    <main className="mx-auto w-full max-w-4xl space-y-6 p-6 print:max-w-none print:p-0">
      <header className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="space-y-1">
          <Link href={`/app/b/${businessId}/invoices`} className="text-sm text-sky-700 hover:underline">← Invoices</Link>
          <h1 className="flex items-center gap-3 text-2xl font-semibold">{inv.invoice_number} <StatusBadge state={state} /></h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {inv.status === "draft" && (
            <Link href={`/app/b/${businessId}/invoices/${invoiceId}/edit`} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium transition hover:border-sky-600">Edit</Link>
          )}
          {original && (
            <Link href={`/app/b/${businessId}/documents/${original.id}`} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium transition hover:border-sky-600">Original PDF</Link>
          )}
          <a href={`/app/b/${businessId}/invoices/${invoiceId}/pdf`} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium transition hover:border-sky-600">Download PDF</a>
          <PrintButton />
          {inv.status !== "void" && (
            <SendInvoice businessId={businessId} invoiceId={invoiceId} isDraft={inv.status === "draft"} defaults={sendDefaults} blocked={blocked} />
          )}
          <InvoiceActions businessId={businessId} invoiceId={invoiceId} status={inv.status} number={inv.invoice_number} />
        </div>
      </header>
      {inv.status === "draft" && (
        <p className="rounded-lg bg-sky-50 p-3 text-sm text-sky-900 print:hidden">
          This is a draft. When it looks right, press <b>Email to client</b>; that sends the PDF and marks it as sent. If you deliver it another way, use <b>Mark as sent</b>. Sent invoices are locked for your records.
        </p>
      )}

      <article className="space-y-8 rounded-xl border border-slate-200 bg-white p-8 print:rounded-none print:border-0 print:p-0">
        <div className="flex flex-wrap justify-between gap-6">
          <div className="space-y-1">
            <div className="text-xl font-semibold">{biz.name}</div>
            <div className="whitespace-pre-line text-sm text-slate-600">{b.address}</div>
            <div className="text-sm text-slate-600">{[b.email, b.phone].filter(Boolean).join(" · ")}</div>
            {b.gst_number && <div className="text-sm text-slate-600">GST/HST no. {b.gst_number}</div>}
            {b.pst_number && inv.pst_cents > 0 && <div className="text-sm text-slate-600">PST no. {b.pst_number}</div>}
            {b.qst_number && inv.qst_cents > 0 && <div className="text-sm text-slate-600">QST no. {b.qst_number}</div>}
          </div>
          <div className="text-right">
            <div className="text-3xl font-light tracking-wide text-slate-400">INVOICE</div>
            <dl className="mt-2 grid grid-cols-[auto_auto] justify-end gap-x-4 text-sm">
              <dt className="text-slate-500">Number</dt><dd className="font-medium">{inv.invoice_number}</dd>
              <dt className="text-slate-500">Date</dt><dd>{inv.issue_date}</dd>
              <dt className="text-slate-500">Due</dt><dd>{inv.due_date}</dd>
            </dl>
          </div>
        </div>
        <div>
          <div className="text-xs font-medium uppercase tracking-wide text-slate-500">Bill to</div>
          <div className="font-medium">{client?.name}</div>
          <div className="whitespace-pre-line text-sm text-slate-600">{client?.address}</div>
          <div className="text-sm text-slate-600">{client?.email}</div>
        </div>
        <table className="w-full text-sm">
          <thead className="border-b border-slate-300 text-left text-slate-500">
            <tr><th className="py-2 font-medium">Description</th><th className="py-2 text-right font-medium">Qty</th><th className="py-2 text-right font-medium">Price</th><th className="py-2 text-right font-medium">Amount</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {lines.map((l) => (
              <tr key={l.id}>
                <td className="whitespace-pre-line py-2 pr-4">{l.description}{inv.pst_cents + inv.qst_cents > 0 && !l.pst_applies && <span className="text-slate-400"> ({pstLabel} exempt)</span>}</td>
                <td className="py-2 text-right tabular-nums">{+l.quantity}</td>
                <td className="py-2 text-right tabular-nums">{money(l.unit_price_cents)}</td>
                <td className="py-2 text-right tabular-nums">{money(l.amount_cents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="ml-auto grid max-w-xs grid-cols-[1fr_auto] gap-x-8 gap-y-1 text-sm">
          <dt className="text-slate-600">Subtotal</dt><dd className="text-right tabular-nums">{money(inv.subtotal_cents)}</dd>
          {inv.gst_cents > 0 && <><dt className="text-slate-600">GST</dt><dd className="text-right tabular-nums">{money(inv.gst_cents)}</dd></>}
          {inv.hst_cents > 0 && <><dt className="text-slate-600">HST ({provName})</dt><dd className="text-right tabular-nums">{money(inv.hst_cents)}</dd></>}
          {inv.pst_cents > 0 && <><dt className="text-slate-600">PST</dt><dd className="text-right tabular-nums">{money(inv.pst_cents)}</dd></>}
          {inv.qst_cents > 0 && <><dt className="text-slate-600">QST</dt><dd className="text-right tabular-nums">{money(inv.qst_cents)}</dd></>}
          <dt className="border-t border-slate-300 pt-1 font-semibold">Total (CAD)</dt><dd className="border-t border-slate-300 pt-1 text-right font-semibold tabular-nums">{money(inv.total_cents)}</dd>
          {paid > 0 && <><dt className="text-slate-600">Paid</dt><dd className="text-right tabular-nums">−{money(paid)}</dd>
            <dt className="font-semibold">Balance due</dt><dd className="text-right font-semibold tabular-nums">{money(Math.max(balance, 0))}</dd></>}
        </dl>
        {(inv.notes || b.invoice_footer) && (
          <div className="space-y-2 border-t border-slate-200 pt-4 text-sm text-slate-600">
            {inv.notes && <p className="whitespace-pre-line">{inv.notes}</p>}
            {b.invoice_footer && <p className="whitespace-pre-line">{b.invoice_footer}</p>}
          </div>
        )}
      </article>

      {emails && emails.length > 0 && (
        <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 text-sm print:hidden">
          <h2 className="font-semibold">Emailed</h2>
          <ul className="divide-y divide-slate-100">
            {emails.map((e) => (
              <li key={e.id} className="flex justify-between gap-3 py-1.5">
                <span>{e.sent_to}</span>
                <span className="text-slate-500">{new Date(e.created_at).toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short" })}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {stripeOn && inv.status === "sent" && balance > 0 && (
        <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 text-sm print:hidden">
          <h2 className="font-semibold">Pay online by card</h2>
          {payLink && payLink.amount_cents === balance ? (
            <>
              <p className="text-slate-600">Your client can pay {money(balance)} with this Stripe link. It is in the emailed invoice and the PDF. When they pay, the payment is recorded here automatically.</p>
              <p className="break-all rounded-lg bg-slate-50 p-2 font-mono text-xs"><a href={payLink.url} target="_blank" rel="noopener noreferrer" className="text-sky-700 hover:underline">{payLink.url}</a></p>
              <form action={checkStripePayments.bind(null, businessId, invoiceId)}><button className="text-sky-700 hover:underline">Check Stripe for payments now</button></form>
            </>
          ) : (
            <>
              <p className="text-slate-600">Make a Stripe link so your client can pay {money(balance)} by card. Emailing the invoice makes one for you.</p>
              <form action={makePayLink.bind(null, businessId, invoiceId)}><button className="rounded-lg bg-sky-700 px-3 py-2 font-semibold text-white transition hover:bg-sky-800">Create pay link</button></form>
            </>
          )}
        </section>
      )}

      {inv.status === "sent" && (
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 print:hidden">
          <h2 className="font-semibold">Payments</h2>
          <ul className="divide-y divide-slate-100 text-sm">
            {payments.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                <span>{p.paid_on} · {p.method || "Payment"}{p.note ? ` · ${p.note}` : ""}</span>
                <span className="flex items-center gap-3">
                  <span className="tabular-nums">{money(p.amount_cents)}</span>
                  <form action={deletePayment.bind(null, businessId, invoiceId, p.id)}><button className="text-red-700 hover:underline">Remove</button></form>
                </span>
              </li>
            ))}
            {payments.length === 0 && <li className="py-2 text-slate-500">No payments yet.</li>}
          </ul>
          {balance > 0 && <PaymentForm businessId={businessId} invoiceId={invoiceId} balance={(balance / 100).toFixed(2)} today={today} />}
        </section>
      )}
    </main>
  );
}

export default function InvoicePage({ params }: PageProps<"/app/b/[businessId]/invoices/[invoiceId]">) {
  return <Suspense fallback={<main className="mx-auto w-full max-w-4xl p-6 text-slate-600">Loading…</main>}><Invoice params={params} /></Suspense>;
}
