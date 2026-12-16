"use client";
import { useActionState, useRef, useState } from "react";
import { PlusIcon } from "@/components/icons";
import { saveClient, type FormState } from "../invoices/actions";

type Client = { id: string; name: string; email: string; address: string; province: string | null; notes: string };
const input = "w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20";

export function ClientForm({ businessId, client, provinces }: { businessId: string; client: Client | null; provinces: readonly (readonly [string, string])[] }) {
  const [open, setOpen] = useState(!!client);
  const form = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState<FormState, FormData>(async (prev: FormState, fd: FormData) => {
    const res = await saveClient(businessId, client?.id ?? null, prev, fd);
    if (res.ok && !client) { form.current?.reset(); setOpen(false); }
    return res;
  }, {});
  const err = (k: string) => state.fieldErrors?.[k] && <span className="text-xs text-red-700">{state.fieldErrors[k]}</span>;

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 font-semibold text-white shadow-sm transition hover:bg-sky-800">
        <PlusIcon /> Add a client
      </button>
    );
  }
  return (
    <form ref={form} action={action} className={`grid gap-3 sm:grid-cols-2 ${client ? "" : "rounded-xl border border-slate-200 bg-white p-4 animate-[fade-up_150ms_ease-out]"}`}>
      <label className="space-y-1 text-sm"><span>Name</span><input name="name" defaultValue={client?.name} required maxLength={120} className={input} />{err("name")}</label>
      <label className="space-y-1 text-sm"><span>Email</span><input name="email" type="email" defaultValue={client?.email} maxLength={200} className={input} />{err("email")}</label>
      <label className="space-y-1 text-sm"><span>Address</span><textarea name="address" defaultValue={client?.address} rows={2} maxLength={300} className={input} /></label>
      <label className="space-y-1 text-sm"><span>Province (for sales tax)</span>
        <select name="province" defaultValue={client?.province ?? ""} className={input}>
          <option value="">Same as my business</option>
          {provinces.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
        </select>
      </label>
      <label className="space-y-1 text-sm sm:col-span-2"><span>Notes</span><input name="notes" defaultValue={client?.notes} maxLength={500} className={input} /></label>
      {state.error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{state.error}</p>}
      {state.ok && client && !pending && <p role="status" className="text-sm text-emerald-700 sm:col-span-2">Saved.</p>}
      <div className="flex gap-2 sm:col-span-2">
        <button disabled={pending} className="rounded-lg bg-sky-700 px-4 py-2 font-semibold text-white transition hover:bg-sky-800 disabled:opacity-50">{pending ? "Saving…" : client ? "Save changes" : "Add client"}</button>
        {!client && <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-100">Cancel</button>}
      </div>
    </form>
  );
}
