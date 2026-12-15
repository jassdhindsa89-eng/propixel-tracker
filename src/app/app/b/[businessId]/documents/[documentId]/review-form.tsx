"use client";
import { useActionState, useMemo, useState } from "react";
import { CATEGORIES, ConfirmedDocument, DOCUMENT_KINDS, documentWarnings } from "@/lib/documents";
import { confirmDocument, deleteDocument, type ConfirmState } from "../actions";

const input = "w-full rounded-lg border border-slate-300 p-2.5";

type Props = { documentId: string; defaults: Record<string, string>; today: string; saved: boolean };

export function ReviewForm({ documentId, defaults, today, saved }: Props) {
  const [values, setValues] = useState(defaults);
  const [state, action, pending] = useActionState<ConfirmState, FormData>(confirmDocument.bind(null, documentId), {});
  const [deleting, setDeleting] = useState(false);

  const warnings = useMemo(() => {
    const parsed = ConfirmedDocument.safeParse(values);
    return parsed.success ? documentWarnings(parsed.data, today) : [];
  }, [values, today]);

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setValues((v) => ({ ...v, [k]: e.target.value }));
  const err = (k: string) => state.fieldErrors?.[k] && <span className="text-xs text-red-700">{state.fieldErrors[k]}</span>;

  const text = (k: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{label}</span>
      <input name={k} value={values[k] ?? ""} onChange={set(k)} className={input} {...props} />
      {err(k)}
    </label>
  );
  const amount = (k: string, label: string) =>
    text(k, label, { inputMode: "decimal", placeholder: "0.00", className: `${input} text-right tabular-nums` });

  return (
    <form action={action} className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1">
          <span className="text-sm font-medium">Type</span>
          <select name="document_kind" value={values.document_kind} onChange={set("document_kind")} className={input}>
            {DOCUMENT_KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        {text("vendor", "From (vendor)", { required: true, maxLength: 120 })}
        {text("document_date", "Date", { type: "date", required: true })}
        {text("due_date", "Due date (bills)", { type: "date" })}
        {text("document_number", "Receipt / invoice number", { maxLength: 60 })}
        {text("vendor_tax_number", "Vendor GST/HST number", { maxLength: 40 })}
      </div>
      {text("description", "Description", { maxLength: 200 })}
      <label className="block space-y-1">
        <span className="text-sm font-medium">Category</span>
        <select name="category" value={values.category} onChange={set("category")} className={input}>
          {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {amount("subtotal_cents", "Subtotal")}
        {amount("gst_cents", "GST")}
        {amount("hst_cents", "HST")}
        {amount("pst_cents", "PST / RST")}
        {amount("qst_cents", "QST")}
        {amount("tip_cents", "Tip")}
        {amount("total_cents", "Total")}
        {text("currency", "Currency", { maxLength: 3, className: `${input} uppercase` })}
      </div>
      {text("payment_method", "Paid with", { maxLength: 60 })}
      <label className="block space-y-1">
        <span className="text-sm font-medium">Notes</span>
        <textarea name="notes" value={values.notes ?? ""} onChange={set("notes")} maxLength={500} rows={3} className={input} />
        {err("notes")}
      </label>

      {warnings.length > 0 && (
        <ul className="space-y-1 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          {warnings.map((w) => <li key={w}>{w}</li>)}
        </ul>
      )}
      {state.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}

      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          disabled={deleting || pending}
          onClick={async () => {
            if (!window.confirm("Delete this document and its file?")) return;
            setDeleting(true);
            await deleteDocument(documentId);
          }}
          className="rounded-lg px-3 py-2.5 text-sm text-red-700 hover:bg-red-50 disabled:opacity-50"
        >
          Delete
        </button>
        <button disabled={pending || deleting} className="rounded-lg bg-sky-700 px-5 py-2.5 font-semibold text-white disabled:opacity-50">
          {saved ? "Save changes" : "Save"}
        </button>
      </div>
    </form>
  );
}
