"use client";
import { useActionState, useState } from "react";
import { needsConfirmation, type AccountAction } from "@/lib/admin-rules";
import { saveAccountNote, setAccountStatus, type AdminState } from "../../actions";

const WORDS: Record<AccountAction, { button: string; busy: string; about: string; confirm?: string }> = {
  approve: { button: "Approve", busy: "Approving…", about: "They can add a business and start working." },
  decline: {
    button: "Decline", busy: "Declining…", about: "They can sign in, but can't add a business.",
    confirm: "They'll see that the account wasn't approved. You can still approve it later.",
  },
  suspend: {
    button: "Suspend", busy: "Suspending…", about: "They lose access to their business records. Nothing is deleted.",
    confirm: "They lose access to every business right away. Their records are kept, and other people in the same businesses can still work.",
  },
  reactivate: { button: "Reactivate", busy: "Reactivating…", about: "They get everything back as they left it." },
};

const primary = "rounded-lg bg-sky-700 px-4 py-2.5 font-semibold text-white transition hover:bg-sky-800 disabled:opacity-50";
const plain = "rounded-lg border border-slate-300 bg-white px-4 py-2.5 font-medium transition hover:border-sky-600 disabled:opacity-50";
const danger = "rounded-lg bg-red-700 px-4 py-2.5 font-semibold text-white transition hover:bg-red-800 disabled:opacity-50";

export function AccountActions({ userId, email, actions, isSelf }: { userId: string; email: string; actions: AccountAction[]; isSelf: boolean }) {
  const [state, submit, pending] = useActionState<AdminState, FormData>(setAccountStatus.bind(null, userId), {});
  const [asking, setAsking] = useState<AccountAction | null>(null);
  if (isSelf) return <p className="text-sm text-slate-600">This is your own account, so you can&apos;t change its access.</p>;
  return (
    <form action={submit} className="space-y-3">
      {asking ? (
        <div role="alertdialog" aria-labelledby="ask" aria-describedby="ask-more" className="space-y-3 rounded-lg border border-red-200 bg-red-50 p-3">
          <p id="ask" className="break-words font-medium text-red-900">{WORDS[asking].button} {email}?</p>
          <p id="ask-more" className="text-sm text-red-900">{WORDS[asking].confirm}</p>
          <div className="flex flex-wrap gap-2">
            <button name="action" value={asking} disabled={pending} className={danger}>{pending ? WORDS[asking].busy : `Yes, ${WORDS[asking].button.toLowerCase()}`}</button>
            <button type="button" autoFocus disabled={pending} onClick={() => setAsking(null)} className={plain}>Cancel</button>
          </div>
        </div>
      ) : (
        <ul className="space-y-3">
          {actions.map((a) => (
            <li key={a} className="flex flex-wrap items-center gap-3">
              {needsConfirmation(a)
                ? <button type="button" disabled={pending} onClick={() => setAsking(a)} className={plain}>{WORDS[a].button}…</button>
                : <button name="action" value={a} disabled={pending} className={primary}>{pending ? WORDS[a].busy : WORDS[a].button}</button>}
              <span className="min-w-48 flex-1 text-sm text-slate-600">{WORDS[a].about}</span>
            </li>
          ))}
        </ul>
      )}
      {state.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
    </form>
  );
}

export function NoteForm({ userId, note }: { userId: string; note: string }) {
  const [state, submit, pending] = useActionState<AdminState, FormData>(saveAccountNote.bind(null, userId), {});
  return (
    <form action={submit} className="space-y-3">
      <textarea key={note} name="note" defaultValue={note} rows={4} maxLength={2000} aria-label="Private note"
        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20" />
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={pending} className={plain}>{pending ? "Saving…" : "Save note"}</button>
        {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
        {state.ok && !pending && <p role="status" className="text-sm text-emerald-700">{state.ok}</p>}
      </div>
    </form>
  );
}
