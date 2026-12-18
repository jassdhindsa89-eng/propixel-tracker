"use client";
import { useActionState, useState, useTransition } from "react";
import { recordPayment, sendInvoiceEmail, setInvoiceStatus, type FormState } from "../actions";

const btn = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium transition hover:border-sky-600 disabled:opacity-50";

export function PrintButton() {
  return <button onClick={() => window.print()} className={btn}>Print / PDF</button>;
}

export function InvoiceActions({ businessId, invoiceId, status, number }: { businessId: string; invoiceId: string; status: string; number: string }) {
  const [pending, start] = useTransition();
  const run = (action: "send" | "void" | "delete", confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    start(async () => {
      const result = await setInvoiceStatus(businessId, invoiceId, action);
      if (result?.error) window.alert(result.error);
    });
  };
  if (status === "draft") {
    return (
      <>
        <button disabled={pending} onClick={() => run("send", `Mark ${number} as sent? It will be locked and counted in your income.`)}
          className="rounded-lg bg-sky-700 px-3 py-2 text-sm font-semibold text-white transition hover:bg-sky-800 disabled:opacity-50">Mark as sent</button>
        <button disabled={pending} onClick={() => run("delete", `Delete draft ${number}?`)} className={`${btn} text-red-700`}>Delete</button>
      </>
    );
  }
  if (status === "sent") {
    return <button disabled={pending} onClick={() => run("void", `Void ${number}? It stays in your records but no longer counts as income or money owed.`)} className={`${btn} text-red-700`}>Void</button>;
  }
  return null;
}

const input = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20";
export function PaymentForm({ businessId, invoiceId, balance, today }: { businessId: string; invoiceId: string; balance: string; today: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(recordPayment.bind(null, businessId, invoiceId), {});
  return (
    <form action={action} className="grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-[9rem_8rem_1fr_1fr_auto] sm:items-end">
      <label className="space-y-1 text-sm"><span>Date received</span><input name="paid_on" type="date" defaultValue={today} className={input} /></label>
      <label className="space-y-1 text-sm"><span>Amount</span><input name="amount_cents" inputMode="decimal" defaultValue={balance} className={input} /></label>
      <label className="space-y-1 text-sm"><span>Method</span><input name="method" placeholder="e-Transfer, cheque…" maxLength={60} className={input} /></label>
      <label className="space-y-1 text-sm"><span>Note</span><input name="note" maxLength={200} className={input} /></label>
      <button disabled={pending} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50">Record payment</button>
      {state.error && <p role="alert" className="text-sm text-red-700 sm:col-span-5">{Object.values(state.fieldErrors ?? {})[0] ?? state.error}</p>}
    </form>
  );
}

/** "Email to client" button and the form it opens. */
export function SendInvoice({
  businessId, invoiceId, defaults, blocked, isDraft,
}: {
  businessId: string; invoiceId: string; isDraft: boolean;
  defaults: { to: string; subject: string; message: string; from: string };
  /** Why sending isn't possible yet, if it isn't. */
  blocked: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(sendInvoiceEmail.bind(null, businessId, invoiceId), {});
  const err = (k: string) => state.fieldErrors?.[k] && <span className="text-xs text-red-700">{state.fieldErrors[k]}</span>;
  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="rounded-lg bg-sky-700 px-3 py-2 text-sm font-semibold text-white transition hover:bg-sky-800">
        Email to client
      </button>
    );
  }
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-slate-900/40 p-4 print:hidden" role="dialog" aria-modal="true" aria-labelledby="send-title"
      onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
      <form action={action} className="w-full max-w-lg animate-[pop_.15s_ease-out] space-y-3 rounded-xl bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="send-title" className="text-lg font-semibold">Email this invoice</h2>
            {!blocked && <p className="text-sm text-slate-600">From {defaults.from}. Replies go to your inbox. The PDF is attached.</p>}
          </div>
          <button type="button" onClick={() => setOpen(false)} className="text-sm text-slate-500 hover:text-slate-800">Close</button>
        </div>
        {blocked ? (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{blocked}</p>
        ) : state.ok ? (
          <div className="space-y-3">
            <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">Sent.{isDraft ? " The invoice is now marked as sent." : ""}</p>
            <button type="button" onClick={() => setOpen(false)} className={btn}>Done</button>
          </div>
        ) : (
          <>
            <label className="block space-y-1 text-sm"><span>To</span>
              <input name="to" defaultValue={defaults.to} required autoFocus className={input} placeholder="client@example.com" />{err("to")}</label>
            <label className="block space-y-1 text-sm"><span>Cc (optional)</span>
              <input name="cc" className={input} placeholder="Separate addresses with commas" />{err("cc")}</label>
            <label className="block space-y-1 text-sm"><span>Subject</span>
              <input name="subject" defaultValue={defaults.subject} maxLength={200} className={input} />{err("subject")}</label>
            <label className="block space-y-1 text-sm"><span>Message</span>
              <textarea name="message" defaultValue={defaults.message} rows={6} maxLength={4000} className={input} />{err("message")}</label>
            {isDraft && <p className="text-xs text-slate-500">Sending marks this draft as sent, which locks it.</p>}
            {state.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} className={btn}>Cancel</button>
              <button disabled={pending} className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-sky-800 disabled:opacity-50">
                {pending ? "Sending…" : "Send"}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}
