"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertIcon, CloseIcon, PlusIcon } from "@/components/icons";
import { addDays, previewTotals } from "@/lib/invoices";
import { money } from "@/lib/format";
import type { TaxRate } from "@/lib/tax";
import { PROVINCES } from "@/lib/business";
import type { EditorLine as Line, NewClientDraft } from "@/lib/invoice-import";
import { saveInvoice } from "./actions";

type Client = { id: string; name: string; province: string | null };
export type EditorInitial = {
  client_id: string; invoice_number: string; issue_date: string; due_date: string; notes: string; lines: Line[];
};
/** Set when the invoice comes from an uploaded PDF. Amounts in cents. */
export type ImportInfo = { sourceDocumentId: string | null; printed: { subtotal: number | null; tax: number | null; total: number | null } };

const NEW = "__new";
const emptyClient: NewClientDraft = { name: "", email: "", address: "", province: "", notes: "" };

const input = "w-full rounded-lg border border-slate-300 px-3 py-2 transition focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20";
const pct = (r: number) => +(r * 100).toFixed(3);
const num = (s: string) => { const n = Number(s.replace(/[$,\s]/g, "")); return Number.isFinite(n) ? n : 0; };

export function InvoiceEditor({
  businessId, invoiceId, clients, initial, rates, businessProvince, termsDays, newClient, importInfo,
}: {
  businessId: string; invoiceId: string | null; clients: Client[]; initial: EditorInitial;
  rates: Record<string, TaxRate>; businessProvince: string; termsDays: number;
  /** Starting details for a client that doesn't exist yet (new invoices only). */
  newClient?: NewClientDraft | null; importInfo?: ImportInfo;
}) {
  const router = useRouter();
  const startNew = !invoiceId && (!!newClient || clients.length === 0);
  const [v, setV] = useState(startNew ? { ...initial, client_id: NEW } : initial);
  const [nc, setNc] = useState<NewClientDraft>(newClient ?? emptyClient);
  const [markSent, setMarkSent] = useState(!!importInfo);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const set = <K extends keyof EditorInitial>(k: K, val: EditorInitial[K]) => setV((s) => ({ ...s, [k]: val }));
  const setLine = (i: number, patch: Partial<Line>) => set("lines", v.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const isNew = v.client_id === NEW;
  const client = clients.find((c) => c.id === v.client_id);
  const clientProvince = isNew ? nc.province : client?.province;
  const province = clientProvince || businessProvince;
  const rate = useMemo(() => rates[province] ?? { gst: 0, hst: 0, pst: 0, qst: 0 }, [rates, province]);
  const t = useMemo(
    () => previewTotals(v.lines.map((l) => ({ quantity: num(l.quantity), unitCents: Math.round(num(l.unit_price) * 100), pst: l.pst_applies })), rate),
    [v.lines, rate],
  );
  const hasPst = rate.pst > 0 || rate.qst > 0;
  const p = importInfo?.printed;
  const mismatch = p && p.total !== null && Math.abs(p.total - t.total) > 1
    ? `The PDF's total is ${money(p.total)}${p.tax !== null ? ` with ${money(p.tax)} tax` : ""}, but this works out to ${money(t.total)}. Check the lines, the ${hasPst ? (rate.qst ? "QST" : "PST") + " ticks and the " : ""}client's province.`
    : null;

  async function save() {
    setBusy(true);
    setError(null);
    const res = await saveInvoice(businessId, invoiceId, {
      ...v,
      client_id: isNew ? "" : v.client_id,
      new_client: isNew ? nc : null,
      mark_sent: markSent,
      source_document_id: importInfo?.sourceDocumentId ?? null,
      lines: v.lines.map((l) => ({ description: l.description, quantity: l.quantity.trim(), unit_price_cents: l.unit_price, pst_applies: hasPst ? l.pst_applies : true })),
    });
    setBusy(false);
    if (res.ok && res.id) router.push(`/app/b/${businessId}/invoices/${res.id}`);
    else { setError(res.error ?? "Could not save."); setFields(res.fieldErrors ?? {}); }
  }
  const err = (k: string) => fields[k] && <span className="text-xs text-red-700">{fields[k]}</span>;
  const bad = (k: string) => (fields[k] ? "border-red-400 ring-1 ring-red-300" : "");
  // Every problem, in plain words, so the red box never hides which field is wrong.
  const problems = Object.entries(fields).map(([k, m]) => {
    const line = /^lines\.(\d+)\./.exec(k);
    return line ? `Line ${Number(line[1]) + 1}: ${m}` : k.startsWith("client.") ? `New client: ${m}` : m;
  });

  return (
    <div className="space-y-6">
      <section className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-1 text-sm sm:col-span-2">
          <span>Client</span>
          <select value={v.client_id} onChange={(e) => set("client_id", e.target.value)} className={input}>
            <option value="">Choose a client…</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            {!invoiceId && <option value={NEW}>+ New client…</option>}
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

      {isNew && (
        <section className="animate-[fade-up_.2s_ease-out] space-y-3 rounded-xl border border-sky-200 bg-sky-50/40 p-4">
          <div>
            <h2 className="font-semibold">New client</h2>
            <p className="text-sm text-slate-600">
              {newClient?.name ? "Filled in from the invoice. Check it; the client is added when you save." : "The client is added when you save the invoice."}
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm"><span>Name</span>
              <input value={nc.name} onChange={(e) => setNc({ ...nc, name: e.target.value })} maxLength={120} className={`${input} bg-white`} />{err("client.name")}</label>
            <label className="space-y-1 text-sm"><span>Email (optional)</span>
              <input type="email" value={nc.email} onChange={(e) => setNc({ ...nc, email: e.target.value })} maxLength={200} className={`${input} bg-white`} />{err("client.email")}</label>
            <label className="space-y-1 text-sm"><span>Address (optional)</span>
              <input value={nc.address} onChange={(e) => setNc({ ...nc, address: e.target.value })} maxLength={300} className={`${input} bg-white`} />{err("client.address")}</label>
            <label className="space-y-1 text-sm"><span>Province (sets the tax)</span>
              <select value={nc.province} onChange={(e) => setNc({ ...nc, province: e.target.value })} className={`${input} bg-white`}>
                <option value="">Same as my business ({businessProvince})</option>
                {PROVINCES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
              </select>{err("client.province")}</label>
            <label className="space-y-1 text-sm sm:col-span-2"><span>Notes (optional)</span>
              <input value={nc.notes} onChange={(e) => setNc({ ...nc, notes: e.target.value })} maxLength={500} className={`${input} bg-white`} />{err("client.notes")}</label>
          </div>
        </section>
      )}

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
                  onChange={(e) => setLine(i, { description: e.target.value })} maxLength={500} className={`${input} ${bad(`lines.${i}.description`)}`} />
                {err(`lines.${i}.description`)}
              </div>
              <div>
                <input aria-label={`Line ${i + 1} quantity`} aria-invalid={!!fields[`lines.${i}.quantity`]} inputMode="decimal" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} className={`${input} text-right ${bad(`lines.${i}.quantity`)}`} />
                {err(`lines.${i}.quantity`)}
              </div>
              <div>
                <input aria-label={`Line ${i + 1} price`} aria-invalid={!!fields[`lines.${i}.unit_price_cents`]} inputMode="decimal" placeholder="0.00" value={l.unit_price} onChange={(e) => setLine(i, { unit_price: e.target.value })} className={`${input} text-right ${bad(`lines.${i}.unit_price_cents`)}`} />
                {err(`lines.${i}.unit_price_cents`)}
              </div>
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
        <p className="px-4 pb-4 text-xs text-slate-500">Tax is for {province}{clientProvince ? " (the client's province)" : " (your province)"}. The final amounts are worked out when you save.</p>
        {mismatch && (
          <p role="status" className="mx-4 mb-4 flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            <AlertIcon width={18} height={18} className="mt-0.5 shrink-0" />
            <span>{mismatch}</span>
          </p>
        )}
      </section>

      <label className="block space-y-1 text-sm"><span>Notes on the invoice (optional)</span>
        <textarea value={v.notes} onChange={(e) => set("notes", e.target.value)} maxLength={1000} rows={3} className={input} />{err("notes")}</label>

      {!invoiceId && (
        <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm">
          <input type="checkbox" checked={markSent} onChange={(e) => setMarkSent(e.target.checked)} className="mt-0.5 size-4 accent-sky-700" />
          <span>
            <span className="font-medium">I already sent this invoice to the client</span>
            <span className="block text-slate-600">It is saved as sent, so it counts as money owed and as income. Leave this off to keep it as a draft you can still change.</span>
          </span>
        </label>
      )}
      {error && (
        <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          <p>{error}</p>
          {problems.length > 0 && <ul className="mt-1 list-disc pl-5">{problems.map((m, i) => <li key={i}>{m}</li>)}</ul>}
        </div>
      )}
      <button onClick={save} disabled={busy} className="rounded-lg bg-sky-700 px-5 py-2.5 font-semibold text-white transition hover:bg-sky-800 disabled:opacity-50">
        {busy ? "Saving…" : markSent ? "Save as sent" : "Save draft"}
      </button>
    </div>
  );
}
