"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { PlusIcon } from "@/components/icons";
import { addExpense, type ExpenseState } from "./actions";

const input = "w-full rounded-lg border border-slate-300 px-3 py-2 transition focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20";

export function AddExpense({ businessId, categories, today }: { businessId: string; categories: string[]; today: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ExpenseState, FormData>(addExpense.bind(null, businessId), {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.ok) form.current?.reset(); }, [state.ok]);
  const err = (k: string) => state.fieldErrors?.[k] && <span className="text-xs text-red-700">{state.fieldErrors[k]}</span>;

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50">
        <PlusIcon /> Add an expense without a receipt
      </button>
    );
  }
  return (
    <form ref={form} action={action} className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 animate-[fade-up_150ms_ease-out]">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Add an expense without a receipt</h2>
        <button type="button" onClick={() => setOpen(false)} className="text-sm text-slate-500 hover:text-slate-800">Close</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-1 text-sm"><span>Date</span><input name="expense_date" type="date" defaultValue={today} required className={input} />{err("expense_date")}</label>
        <label className="space-y-1 text-sm"><span>Vendor</span><input name="vendor" required maxLength={120} className={input} />{err("vendor")}</label>
        <label className="space-y-1 text-sm"><span>Category</span>
          <select name="category" defaultValue="Other" className={input}>{categories.map((c) => <option key={c}>{c}</option>)}</select>
        </label>
        <label className="space-y-1 text-sm"><span>Description</span><input name="description" maxLength={200} className={input} /></label>
        <label className="space-y-1 text-sm"><span>Subtotal</span><input name="subtotal_cents" inputMode="decimal" placeholder="0.00" className={input} />{err("subtotal_cents")}</label>
        <label className="space-y-1 text-sm"><span>GST</span><input name="gst_cents" inputMode="decimal" placeholder="0.00" className={input} />{err("gst_cents")}</label>
        <label className="space-y-1 text-sm"><span>HST</span><input name="hst_cents" inputMode="decimal" placeholder="0.00" className={input} />{err("hst_cents")}</label>
        <label className="space-y-1 text-sm"><span>PST</span><input name="pst_cents" inputMode="decimal" placeholder="0.00" className={input} />{err("pst_cents")}</label>
        <label className="space-y-1 text-sm"><span>Total</span><input name="total_cents" inputMode="decimal" required placeholder="0.00" className={input} />{err("total_cents")}</label>
        <label className="space-y-1 text-sm"><span>Currency</span><input name="currency" defaultValue="CAD" maxLength={3} className={input} />{err("currency")}</label>
        <label className="space-y-1 text-sm"><span>Paid with</span><input name="payment_method" maxLength={60} className={input} /></label>
        <label className="space-y-1 text-sm"><span>Notes</span><input name="notes" maxLength={500} className={input} /></label>
      </div>
      {state.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
      {state.ok && !pending && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Saved. Add another or close.</p>}
      <button disabled={pending} className="rounded-lg bg-sky-700 px-4 py-2.5 font-semibold text-white transition hover:bg-sky-800 disabled:opacity-50">{pending ? "Saving…" : "Save expense"}</button>
    </form>
  );
}
