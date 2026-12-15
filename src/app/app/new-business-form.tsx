"use client";
import { useActionState } from "react";
import { BUSINESS_KINDS, PROVINCES } from "@/lib/business";
import { createBusiness, type CreateState } from "./actions";

export function NewBusinessForm() {
  const [state, action, pending] = useActionState<CreateState, FormData>(createBusiness, {});
  return (
    <form action={action} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="font-semibold">Add a business</h2>
      <input name="name" required maxLength={120} placeholder="Business name" className="w-full rounded-lg border border-slate-300 p-3" />
      <select name="kind" className="w-full rounded-lg border border-slate-300 p-3" defaultValue="corporation">
        {BUSINESS_KINDS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
      </select>
      <select name="province" className="w-full rounded-lg border border-slate-300 p-3" defaultValue="BC">
        {PROVINCES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
      </select>
      {state.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
      <button disabled={pending} className="w-full rounded-lg bg-sky-700 p-3 font-semibold text-white disabled:opacity-50">Add business</button>
    </form>
  );
}
