import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { CheckIcon } from "@/components/icons";
import { getAccount } from "@/lib/admin";
import { actionsFor, onboarding, onboardingSummary, showDateTime } from "@/lib/admin-rules";
import { ActivityList } from "../../activity/activity-list";
import { AdminPage, Card, StatusBadge, When } from "../../ui";
import { AccountActions, NoteForm } from "./account-forms";

export const metadata = { title: "Account" };
type Props = PageProps<"/admin/accounts/[accountId]">;

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><dt className="text-slate-500">{label}</dt><dd className="font-medium">{children}</dd></div>;
}

async function Account({ params }: Pick<Props, "params">) {
  const { accountId } = await params;
  if (!z.uuid().safeParse(accountId).success) notFound();
  const a = await getAccount(accountId);
  if (!a) notFound();
  const progress = onboarding(a);
  const summary = onboardingSummary(a, new Date());
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="break-all text-lg font-semibold">{a.email ?? "No email"}</h2>
        <StatusBadge status={a.status} />
        {a.is_admin && <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-medium text-sky-800">Admin</span>}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card title="Details">
          <dl className="grid grid-cols-2 gap-4 text-sm">
            <Fact label="Signed up"><When at={a.created_at} /></Fact>
            <Fact label="Last sign-in"><When at={a.last_sign_in_at} /></Fact>
            <Fact label="Email confirmed">{a.email_confirmed_at ? <When at={a.email_confirmed_at} /> : "No"}</Fact>
            <Fact label="Two-step set up">{a.two_step_at ? <When at={a.two_step_at} /> : "No"}</Fact>
            <Fact label="Status since"><When at={a.status_changed_at} never="Sign-up" /></Fact>
            <Fact label="Businesses">{a.businesses.length}</Fact>
          </dl>
          {a.businesses.length > 0 && (
            <ul className="mt-4 divide-y divide-slate-100 border-t border-slate-100 text-sm">
              {a.businesses.map((b) => (
                <li key={b.id} className="flex justify-between gap-3 py-2">
                  <Link href={`/admin/businesses?q=${encodeURIComponent(b.name)}`} className="min-w-0 break-words text-sky-700 hover:underline">{b.name}</Link>
                  <span className="shrink-0 text-slate-500">{b.role === "owner" ? "Owner" : "Member"}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Onboarding" action={<span className={`text-right text-sm ${summary.tone === "stuck" ? "font-medium text-amber-700" : "text-slate-500"}`}>{summary.text}</span>}>
          <ol className="space-y-3">
            {progress.steps.map((s) => (
              <li key={s.key} className="flex items-center gap-3 text-sm">
                <span className={`grid size-6 shrink-0 place-items-center rounded-full ${s.done ? "bg-sky-700 text-white" : "border border-slate-300"}`}>
                  {s.done && <CheckIcon width={14} height={14} />}
                </span>
                <span className={s.done ? "" : "text-slate-600"}>{s.label}</span>
                <span className="ml-auto text-slate-500">{s.done ? "Done" : s.key === progress.next?.key ? "Next" : "Not yet"}</span>
              </li>
            ))}
          </ol>
        </Card>

        <Card title="Access">
          {/* key: a new status starts the buttons over, without a leftover question. */}
          <AccountActions key={a.status} userId={a.user_id} email={a.email ?? "this account"} actions={actionsFor(a.status, a.is_self)} isSelf={a.is_self} />
        </Card>
        <Card title="Private note" note="Only admins see this.">
          <NoteForm userId={a.user_id} note={a.admin_note} />
        </Card>
      </div>

      <Card title="Changes to this account">
        <ActivityList rows={a.activity} empty={`No changes since sign-up on ${showDateTime(a.created_at)}.`} />
      </Card>
    </div>
  );
}

export default function AccountPage({ params }: Props) {
  return (
    <>
      <p className="mx-auto -mb-4 w-full max-w-6xl px-4 pt-4 text-sm sm:px-6 sm:pt-6"><Link href="/admin/accounts" className="text-sky-700 hover:underline">← All accounts</Link></p>
      <AdminPage title="Account"><Account params={params} /></AdminPage>
    </>
  );
}
