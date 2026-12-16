"use client";
import { useActionState, useTransition } from "react";
import { recordPayment, setInvoiceStatus, type FormState } from "../actions";

const btn = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium transition hover:border-sky-600 disabled:opacity-50";

export function PrintButton() {
  return <button onClick={() => window.print()} className={btn}>Print / PDF</button>;
}

export function InvoiceActions({ businessId, invoiceId, status, number }: { businessId: string; invoiceId: string; status: string; number: string }) {
  const [pending, start] = useTransition();
  const run = (action: "send" | "void" | "delete", confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    start(() => setInvoiceStatus(businessId, invoiceId, action));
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
