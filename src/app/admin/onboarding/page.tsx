import Link from "next/link";
import { listAccounts } from "@/lib/admin";
import { listParams, onboarding, ONBOARDING_FILTERS, onboardingSummary, PAGE_SIZE } from "@/lib/admin-rules";
import { AdminPage, Empty, Pager, Search, StepDots, tableBox, Tabs, td, th } from "../ui";

export const metadata = { title: "Onboarding" };
type Props = PageProps<"/admin/onboarding">;
const BASE = "/admin/onboarding";
const TONE = { stuck: "font-medium text-amber-700", done: "text-emerald-700", waiting: "text-slate-600" };

async function Onboarding({ searchParams }: Pick<Props, "searchParams">) {
  const { q, filter, page, offset } = listParams(await searchParams, ONBOARDING_FILTERS);
  const { rows, total, counts } = await listAccounts({ q, filter, offset, limit: PAGE_SIZE });
  const now = new Date();
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Tabs base={BASE} filters={ONBOARDING_FILTERS} current={filter} q={q} counts={counts} />
        <Search base={BASE} q={q} filter={filter} label="Search by email" />
      </div>
      {rows.length === 0 ? <Empty>{q ? `No accounts match “${q}”.` : filter === "stuck" ? "Nobody is stuck." : "No accounts here."}</Empty> : (
        <div className={tableBox}>
          <table className="w-full text-sm">
            <thead className="hidden bg-slate-50 text-left text-slate-600 md:table-header-group">
              <tr><th className={th}>Account</th><th className={th}>Progress</th><th className={th}>Next step</th><th className={th}>Where they are</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((a) => {
                const progress = onboarding(a);
                const summary = onboardingSummary(a, now);
                const next = progress.next?.label ?? "None";
                return (
                  <tr key={a.user_id} className="hover:bg-slate-50">
                    <td className={td}>
                      <Link href={`/admin/accounts/${a.user_id}`} className="break-all font-medium text-sky-700 hover:underline">{a.email ?? "No email"}</Link>
                      <div className="mt-2 space-y-1 md:hidden">
                        <StepDots progress={progress} />
                        {progress.next && <div className="text-slate-600">Next: {next}</div>}
                        <div className={TONE[summary.tone]}>{summary.text}</div>
                      </div>
                    </td>
                    <td className={`${td} hidden md:table-cell`}><span className="flex h-5 items-center"><StepDots progress={progress} /></span></td>
                    <td className={`${td} hidden md:table-cell`}>{next}</td>
                    <td className={`${td} hidden md:table-cell ${TONE[summary.tone]}`}>{summary.text}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pager base={BASE} page={page} total={total} shown={rows.length} q={q} filter={filter} />
      <p className="text-xs text-slate-500">
        The steps are: email confirmed, two-step set up, first business, business details filled in (an address, and an email or phone number), then a first document or invoice.
        Someone is stuck after 3 days without moving to the next step.
      </p>
    </div>
  );
}

export default function OnboardingPage({ searchParams }: Props) {
  return <AdminPage title="Onboarding" intro="How far each account has got, and who has stopped."><Onboarding searchParams={searchParams} /></AdminPage>;
}
