"use client";
import { useActionState, useState, useTransition } from "react";
import { DEFAULT_ACCENT, DEFAULT_BRAND, LOGO_MAX_CHARS, TEMPLATE_MAX_BYTES, type InvoiceDesign } from "@/lib/invoice-design";
import { prepareUploadFile } from "@/lib/prepare-image";
import { CaptureInputs } from "@/components/capture-inputs";
import { readTemplateAction, saveDesign, type DesignState } from "./actions";

const input = "w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20";
const card = "space-y-4 rounded-xl border border-slate-200 bg-white p-4";
type Key = keyof InvoiceDesign;
const KEYS: Key[] = ["legal_name", "website", "registration_note", "tagline", "brand_color", "accent_color", "logo_data_url", "payment_methods", "invoice_footer", "invoice_notes"];

/** Shrinks a logo to at most 900×300 so it stays small enough to store and fast to print. */
async function shrinkLogo(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 900 / bitmap.width, 300 / bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const png = canvas.toDataURL("image/png");
  if (png.length <= LOGO_MAX_CHARS) return png;
  return canvas.toDataURL("image/jpeg", 0.9);
}

export function DesignForm({ businessId, values }: { businessId: string; values: Record<string, string> }) {
  const [state, action, pending] = useActionState<DesignState, FormData>(saveDesign.bind(null, businessId), {});
  const [v, setV] = useState<Record<Key, string>>(() => Object.fromEntries(KEYS.map((k) => [k, values[k] ?? ""])) as Record<Key, string>);
  const [note, setNote] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [reading, startReading] = useTransition();
  const set = (k: Key, val: string) => setV((s) => ({ ...s, [k]: val }));

  async function pickLogo(file: File | undefined) {
    if (!file) return;
    setNote(null);
    try {
      const prepared = await prepareUploadFile(file);
      const url = await shrinkLogo(prepared);
      if (url.length > LOGO_MAX_CHARS) setNote({ tone: "error", text: "That logo is too detailed to store. Try a simpler or smaller image." });
      else set("logo_data_url", url);
    } catch {
      setNote({ tone: "error", text: "Could not open that image. Use a PNG or JPEG." });
    }
  }

  function readTemplate(file: File | undefined) {
    if (!file) return;
    setNote(null);
    startReading(async () => {
      const prepared = await prepareUploadFile(file, { maxBytes: TEMPLATE_MAX_BYTES });
      if (prepared.size > TEMPLATE_MAX_BYTES) {
        setNote({ tone: "error", text: "That file is over 3 MB. Try a smaller PDF or image." });
        return;
      }
      const fd = new FormData();
      fd.set("template", prepared);
      const res = await readTemplateAction(businessId, fd);
      if (res.error || !res.values) return setNote({ tone: "error", text: res.error ?? "Could not read the template." });
      const found = Object.keys(res.values).length;
      setV((s) => ({ ...s, ...res.values }));
      setNote({ tone: "ok", text: found ? `Filled in ${found} fields from your template. Check them, add your logo, then save.` : "Nothing to fill in was found on that file." });
    });
  }

  const text = (k: Key, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="space-y-1 text-sm"><span>{label}</span><input name={k} value={v[k]} onChange={(e) => set(k, e.target.value)} className={input} {...props} /></label>
  );
  const area = (k: Key, label: string, hint: string, max: number, placeholder: string) => (
    <label className="space-y-1 text-sm sm:col-span-2"><span>{label}</span>
      <textarea name={k} value={v[k]} onChange={(e) => set(k, e.target.value)} rows={k === "payment_methods" ? 8 : 4} maxLength={max} placeholder={placeholder} className={`${input} font-mono text-[13px]`} />
      <span className="block text-xs text-slate-500">{hint}</span></label>
  );
  const colour = (k: "brand_color" | "accent_color", label: string, fallback: string) => (
    <label className="space-y-1 text-sm"><span>{label}</span>
      <span className="flex gap-2">
        <input type="color" aria-label={`${label} picker`} value={v[k] || fallback} onChange={(e) => set(k, e.target.value)} className="h-10 w-12 cursor-pointer rounded border border-slate-300" />
        <input name={k} value={v[k]} onChange={(e) => set(k, e.target.value)} placeholder={fallback} maxLength={7} className={input} />
      </span></label>
  );

  return (
    <div className="space-y-6">
      <section className={`${card} border-sky-200 bg-sky-50`}>
        <div>
          <h2 className="font-semibold">Start from your own template</h2>
          <p className="text-sm text-slate-600">Upload a blank invoice (PDF or image). AI reads its colours, payment methods and notes and fills in the form below. Nothing is saved until you press Save.</p>
        </div>
        {reading ? (
          <p className="text-sm font-semibold text-sky-800" aria-live="polite">Reading your template…</p>
        ) : (
          <CaptureInputs
            fileAccept="application/pdf,image/png,image/jpeg,image/webp,image/heic,image/heif"
            fileLabel="Upload template"
            onPick={(files) => readTemplate(files[0])}
          />
        )}
      </section>

      {note && <p role={note.tone === "error" ? "alert" : "status"} className={`rounded-lg p-3 text-sm ${note.tone === "error" ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-800"}`}>{note.text}</p>}

      <form action={action} className="space-y-6">
        <section className={card}>
          <h2 className="font-semibold">Logo and colours</h2>
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex h-20 w-64 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white p-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- inline data URL */}
              {v.logo_data_url ? <img src={v.logo_data_url} alt="Your logo" className="max-h-full max-w-full object-contain" /> : <span className="text-sm text-slate-500">No logo yet</span>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <CaptureInputs
                disabled={reading}
                fileAccept="image/png,image/jpeg,image/heic,image/heif"
                fileLabel={v.logo_data_url ? "Change logo" : "Upload logo"}
                onPick={(files) => void pickLogo(files[0])}
              />
              {v.logo_data_url && <button type="button" onClick={() => set("logo_data_url", "")} className="min-h-11 rounded-lg px-3 text-sm text-slate-600 transition hover:bg-red-50 hover:text-red-700">Remove</button>}
            </div>
            <input type="hidden" name="logo_data_url" value={v.logo_data_url} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {colour("brand_color", "Main colour (titles, table header)", DEFAULT_BRAND)}
            {colour("accent_color", "Accent colour (badges, highlights)", DEFAULT_ACCENT)}
          </div>
        </section>

        <section className={`${card} grid gap-4 sm:grid-cols-2`}>
          <h2 className="font-semibold sm:col-span-2">Letterhead</h2>
          {text("legal_name", "Legal name (shown under the logo)", { maxLength: 120, placeholder: "ACME DENTAL INC." })}
          {text("website", "Website", { maxLength: 120, placeholder: "example.ca" })}
          {text("registration_note", "Registration line", { maxLength: 120, placeholder: "BC Inc. No. BC1234567" })}
          {text("tagline", "Footer band", { maxLength: 200, placeholder: "Your Practice · Services · City" })}
        </section>

        <section className={`${card} grid gap-4 sm:grid-cols-2`}>
          <h2 className="font-semibold sm:col-span-2">Payment and notes</h2>
          {area("payment_methods", "How to pay", "One method per block: a heading line, then its details. Leave a blank line between methods.", 2000,
            "Interac e-Transfer\nSend to billing@example.ca. Put the invoice number in the message.\n\nCheque\nPayable to Example Inc.")}
          {area("invoice_footer", "Thank-you note", "Printed under “Thank you for your business.”", 1000, "Managed services renew monthly. Project work is billed on completion.")}
          {area("invoice_notes", "Other notes", "One per line. Text before a colon prints in bold, e.g. “Late payments: 1.5% per month”.", 1000,
            "Late payments: balances unpaid after the due date accrue interest at 1.5% per month.\nBilling questions? Email billing@example.ca")}
        </section>

        {state.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
        {state.ok && !pending && <p role="status" className="text-sm text-emerald-700">Saved. New downloads and emails use this design.</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button disabled={pending || reading} className="rounded-lg bg-sky-700 px-4 py-2.5 font-semibold text-white transition hover:bg-sky-800 disabled:opacity-50">{pending ? "Saving…" : "Save design"}</button>
          <a href={`/app/b/${businessId}/settings/design/preview`} target="_blank" rel="noopener" className="rounded-lg px-4 py-2.5 text-sm font-medium text-sky-700 ring-1 ring-slate-300 transition hover:bg-sky-50">Preview a sample invoice</a>
          <span className="text-xs text-slate-500">The preview shows the last saved design.</span>
        </div>
      </form>
    </div>
  );
}
