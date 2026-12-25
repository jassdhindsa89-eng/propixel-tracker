import { Suspense } from "react";
import { redirect } from "next/navigation";
import { BuiltBy, Wordmark } from "@/components/brand";
import { accountStatus, requireSession } from "@/lib/auth";

export const metadata = { title: "Your account" };

const MESSAGES: Record<string, { title: string; body: string[] }> = {
  pending: {
    title: "We're reviewing your account",
    body: [
      "Thanks for signing up. We look at every new account before it opens, and yours is next to be checked.",
      "There's nothing else you need to do. Once it's approved you can add your business and get started.",
    ],
  },
  declined: {
    title: "We couldn't approve your account",
    body: ["This account wasn't approved, so it can't be used to keep business records."],
  },
  suspended: {
    title: "Your account is paused",
    body: ["You can't open your business records right now. Nothing has been deleted: everything is kept as you left it."],
  },
};

async function Status() {
  const { email } = await requireSession();
  const status = await accountStatus();
  const message = MESSAGES[status ?? ""];
  if (!message) redirect("/app");
  return (
    <>
      <h1 className="mb-4 mt-8 text-2xl font-semibold">{message.title}</h1>
      <div className="space-y-3 text-slate-600">
        {message.body.map((p) => <p key={p}>{p}</p>)}
      </div>
      <p className="mt-6 text-sm text-slate-500">Signed in as <span className="break-all">{email}</span></p>
      <div className="mt-3 flex flex-wrap gap-3">
        {status === "pending" && (
          // A plain link, so the browser asks the server again.
          <a href="/app" className="rounded-lg bg-sky-700 px-4 py-2.5 font-semibold text-white transition hover:bg-sky-800">Check again</a>
        )}
        <form action="/auth/signout" method="post">
          <button className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 font-medium transition hover:border-sky-600">Sign out</button>
        </form>
      </div>
    </>
  );
}

/** Where people go when their account is waiting, declined or suspended. */
export default function AccountStatusPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col p-6 pt-16">
      <Wordmark href="/account-status" />
      <Suspense fallback={<p className="mt-8 text-slate-600">Loading…</p>}>
        <Status />
      </Suspense>
      <BuiltBy className="mt-auto pt-10" />
    </main>
  );
}
