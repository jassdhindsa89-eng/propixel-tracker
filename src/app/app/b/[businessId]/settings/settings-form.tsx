"use client";
import { useActionState } from "react";
import { saveSettings, type SettingsState } from "./actions";

const input = "w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20";

export function SettingsForm({ businessId, values }: { businessId: string; values: Record<string, string> }) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(saveSettings.bind(null, businessId), {});
  const f = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="space-y-1 text-sm"><span>{label}</span><input name={name} defaultValue={values[name]} className={input} {...props} /></label>
  );
  return (
    <form action={action} className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
      {f("name", "Business name", { required: true, maxLength: 120 })}
      {f("email", "Email on invoices", { type: "email", maxLength: 200 })}
      <label className="space-y-1 text-sm"><span>Address</span><textarea name="address" defaultValue={values.address} rows={3} maxLength={300} className={input} /></label>
      {f("phone", "Phone", { maxLength: 40 })}
      {f("gst_number", "GST/HST number", { placeholder: "123456789 RT 0001", maxLength: 20 })}
      {f("pst_number", "PST number (BC, SK, MB)", { placeholder: "PST-1234-5678", maxLength: 40 })}
      {f("qst_number", "QST number (Quebec)", { maxLength: 40 })}
      {f("payment_terms_days", "Payment terms (days)", { type: "number", min: 0, max: 365 })}
      <label className="space-y-1 text-sm sm:col-span-2"><span>Invoice footer (payment instructions, thank-you note)</span>
        <textarea name="invoice_footer" defaultValue={values.invoice_footer} rows={3} maxLength={1000} placeholder="Pay by e-Transfer to billing@example.ca. Thank you for your business!" className={input} /></label>
      {state.error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{state.error}</p>}
      {state.ok && !pending && <p role="status" className="text-sm text-emerald-700 sm:col-span-2">Saved.</p>}
      <div className="sm:col-span-2"><button disabled={pending} className="rounded-lg bg-sky-700 px-4 py-2.5 font-semibold text-white transition hover:bg-sky-800 disabled:opacity-50">{pending ? "Saving…" : "Save"}</button></div>
    </form>
  );
}
