"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CloseIcon, PlusIcon } from "@/components/icons";
import { addDays, previewTotals } from "@/lib/invoices";
import { money } from "@/lib/format";
import type { TaxRate } from "@/lib/tax";
import { saveInvoice } from "./actions";

type Client = { id: string; name: string; province: string | null };
type Line = { description: string; quantity: string; unit_price: string; pst_applies: boolean };
export type EditorInitial = {
  client_id: string; invoice_number: string; issue_date: string; due_date: string; notes: string; lines: Line[];
};

const input = "w-full rounded-lg border border-slate-300 px-3 py-2 transition focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20";
const pct = (r: number) => +(r * 100).toFixed(3);
const num = (s: string) => { const n = Number(s.replace(/[$,\s]/g, "")); return Number.isFinite(n) ? n : 0; };

export function InvoiceEditor({
  businessId, invoiceId, clients, initial, rates, businessProvince, termsDays,
}: {
  businessId: string; invoiceId: string | null; clients: Client[]; initial: EditorInitial;
  rates: Record<string, TaxRate>; businessProvince: string; termsDays: number;
}) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const set = <K extends keyof EditorInitial>(k: K, val: EditorInitial[K]) => setV((s) => ({ ...s, [k]: val }));
  const setLine = (i: number, patch: Partial<Line>) => set("lines", v.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const client = clients.find((c) => c.id === v.client_id);
  const province = client?.province || businessProvince;
  const rate = useMemo(() => rates[province] ?? { gst: 0, hst: 0, pst: 0, qst: 0 }, [rates, province]);
  const t = useMemo(
    () => previewTotals(v.lines.map((l) => ({ quantity: num(l.quantity), unitCents: Math.round(num(l.unit_price) * 100), pst: l.pst_applies })), rate),
    [v.lines, rate],
  );
  const hasPst = rate.pst > 0 || rate.qst > 0;

  async function save() {
    setBusy(true);
    setError(null);
    const res = await saveInvoice(businessId, invoiceId, {
      ...v,
      lines: v.lines.map((l) => ({ description: l.description, quantity: l.quantity.trim(), unit_price_cents: l.unit_price, pst_applies: hasPst ? l.pst_applies : true })),
    });
    setBusy(false);
    if (res.ok && res.id) router.push(`/app/b/${businessId}/invoices/${res.id}`);
    else { setError(res.error ?? "Could not save."); setFields(res.fieldErrors ?? {}); }
  }
  const err = (k: string) => fields[k] && <span className="text-xs text-red-700">{fields[k]}</span>;

  return (
    <div className="space-y-6">
      <section className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-1 text-sm sm:col-span-2">
          <span>Client</span>
          <select value={v.client_id} onChange={(e) => set("client_id", e.target.value)} className={input}>
            <option value="">Choose a client…</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {err("client_id")}
          <Link href={`/app/b/${businessId}/clients`} className="block text-xs text-sky-700 hover:underline">Add or edit clients</Link>
        </label>
        <label className="space-y-1 text-sm"><span>Invoice number</span>
          <input value={v.invoice_number} onChange={(e) => set("invoice_number", e.target.value)} maxLength={30} className={input} />{err("invoice_number")}</label>
        <div />
        <label className="space-y-1 text-sm"><span>Invoice date</span>
          <input type="date" value={v.issue_date} className={input}
            onChange={(e) => setV((s) => ({ ...s, issue_date: e.target.value, due_date: e.target.value ? addDays(e.target.value, termsDays) : s.due_date }))} />{err("issue_date")}</label>
        <label className="space-y-1 text-sm"><span>Due date</span>
          <input type="date" value={v.due_date} onChange={(e) => set("due_date", e.target.value)} className={input} />{err("due_date")}</label>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="hidden grid-cols-[1fr_6rem_8rem_8rem_auto_2rem] gap-3 border-b border-slate-100 px-4 py-2 text-sm text-slate-500 md:grid">
          <span>Description</span><span className="text-right">Qty</span><span className="text-right">Price</span><span className="text-right">Amount</span>
          <span>{hasPst ? (rate.qst ? "QST" : "PST") : ""}</span><span />
        </div>
        <ul className="divide-y divide-slate-100">
          {v.lines.map((l, i) => (
            <li key={i} className="grid gap-2 px-4 py-3 md:grid-cols-[1fr_6rem_8rem_8rem_auto_2rem] md:items-center md:gap-3">
              <div>
                <input aria-label={`Line ${i + 1} description`} placeholder="e.g. Managed IT services, December" value={l.description}
                  onChange={(e) => setLine(i, { description: e.target.value })} maxLength={500} className={input} />
                {err(`lines.${i}.description`)}
              </div>
              <input aria-label={`Line ${i + 1} quantity`} inputMode="decimal" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} className={`${input} text-right`} />
              <input aria-label={`Line ${i + 1} price`} inputMode="decimal" placeholder="0.00" value={l.unit_price} onChange={(e) => setLine(i, { unit_price: e.target.value })} className={`${input} text-right`} />
              <span className="text-right tabular-nums">{money(Math.round(num(l.quantity) * num(l.unit_price) * 100))}</span>
              {hasPst ? (
                <label className="flex items-center gap-1 text-sm" title={`Charge ${rate.qst ? "QST" : "PST"} on this line`}>
                  <input type="checkbox" checked={l.pst_applies} onChange={(e) => setLine(i, { pst_applies: e.target.checked })} className="size-4 accent-sky-700" />
                  <span className="md:sr-only">Charge {rate.qst ? "QST" : "PST"}</span>
                </label>
              ) : <span />}
              <button type="button" aria-label={`Remove line ${i + 1}`} disabled={v.lines.length === 1}
                onClick={() => set("lines", v.lines.filter((_, j) => j !== i))}
                className="justify-self-end rounded p-1 text-slate-400 transition hover:bg-red-50 hover:text-red-700 disabled:opacity-30"><CloseIcon width={16} height={16} /></button>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-start justify-between gap-4 border-t border-slate-100 p-4">
          <button type="button" onClick={() => set("lines", [...v.lines, { description: "", quantity: "1", unit_price: "", pst_applies: false }])}
            className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-medium text-sky-700 transition hover:bg-sky-50"><PlusIcon width={16} height={16} /> Add a line</button>
          <dl className="grid min-w-64 grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
            <dt className="text-slate-600">Subtotal</dt><dd className="text-right tabular-nums">{money(t.sub)}</dd>
            {rate.gst > 0 && <><dt className="text-slate-600">GST {pct(rate.gst)}%</dt><dd className="text-right tabular-nums">{money(t.gst)}</dd></>}
            {rate.hst > 0 && <><dt className="text-slate-600">HST {pct(rate.hst)}%</dt><dd className="text-right tabular-nums">{money(t.hst)}</dd></>}
            {rate.pst > 0 && <><dt className="text-slate-600">PST {pct(rate.pst)}%</dt><dd className="text-right tabular-nums">{money(t.pst)}</dd></>}
            {rate.qst > 0 && <><dt className="text-slate-600">QST {pct(rate.qst)}%</dt><dd className="text-right tabular-nums">{money(t.qst)}</dd></>}
            <dt className="border-t border-slate-200 pt-1 font-semibold">Total</dt><dd className="border-t border-slate-200 pt-1 text-right font-semibold tabular-nums">{money(t.total)}</dd>
          </dl>
        </div>
        {hasPst && <p className="px-4 pb-3 text-xs text-slate-500">Tick {rate.qst ? "QST" : "PST"} on lines that are taxable. Many services are exempt; goods and software usually are not. Check with your accountant if unsure.</p>}
        <p className="px-4 pb-4 text-xs text-slate-500">Tax is for {province}{client?.province ? " (the client's province)" : " (your province)"}. The final amounts are worked out when you save.</p>
      </section>

      <label className="block space-y-1 text-sm"><span>Notes on the invoice (optional)</span>
        <textarea value={v.notes} onChange={(e) => set("notes", e.target.value)} maxLength={1000} rows={3} className={input} /></label>

      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <button onClick={save} disabled={busy} className="rounded-lg bg-sky-700 px-5 py-2.5 font-semibold text-white transition hover:bg-sky-800 disabled:opacity-50">
        {busy ? "Saving…" : "Save draft"}
      </button>
    </div>
  );
}
