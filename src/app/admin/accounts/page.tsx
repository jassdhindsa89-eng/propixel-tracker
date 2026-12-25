import Link from "next/link";
import { listAccounts } from "@/lib/admin";
import { ACCOUNT_FILTERS, listParams, PAGE_SIZE, plural } from "@/lib/admin-rules";
import { AdminPage, Empty, Pager, Search, StatusBadge, tableBox, Tabs, td, th, When } from "../ui";

export const metadata = { title: "Accounts" };
type Props = PageProps<"/admin/accounts">;
const BASE = "/admin/accounts";

async function Accounts({ searchParams }: Pick<Props, "searchParams">) {
  const { q, filter, page, offset } = listParams(await searchParams, ACCOUNT_FILTERS);
  const { rows, total, counts } = await listAccounts({ q, filter, offset, limit: PAGE_SIZE });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Tabs base={BASE} filters={ACCOUNT_FILTERS} current={filter} q={q} counts={counts} />
        <Search base={BASE} q={q} filter={filter} label="Search by email" />
      </div>
      {rows.length === 0 ? <Empty>{q ? `No accounts match “${q}”.` : "No accounts here."}</Empty> : (
        <div className={tableBox}>
          <table className="w-full text-sm">
            <thead className="hidden bg-slate-50 text-left text-slate-600 md:table-header-group">
              <tr>
                <th className={th}>Email</th><th className={th}>Signed up</th><th className={th}>Last sign-in</th>
                <th className={th}>Email confirmed</th><th className={th}>Two-step</th><th className={`${th} text-right`}>Businesses</th><th className={th}>Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((a) => (
                <tr key={a.user_id} className="hover:bg-slate-50">
                  <td className={`${td} md:min-w-60`}>
                    <Link href={`${BASE}/${a.user_id}`} className="break-all font-medium text-sky-700 hover:underline">{a.email ?? "No email"}</Link>
                    {/* On a phone the other columns fold into these lines. */}
                    <div className="mt-1 space-y-0.5 text-slate-600 md:hidden">
                      <StatusBadge status={a.status} />
                      <div>Signed up <When at={a.created_at} /></div>
                      <div>Last sign-in: <When at={a.last_sign_in_at} /></div>
                      <div>{a.email_confirmed_at ? "Email confirmed" : "Email not confirmed"}, {a.two_step_at ? "two-step on" : "no two-step yet"}</div>
                      <div>{plural(a.business_count, "business", "businesses")}</div>
                    </div>
                  </td>
                  <td className={`${td} hidden md:table-cell`}><When at={a.created_at} /></td>
                  <td className={`${td} hidden md:table-cell`}><When at={a.last_sign_in_at} /></td>
                  <td className={`${td} hidden md:table-cell`}>{a.email_confirmed_at ? "Yes" : "No"}</td>
                  <td className={`${td} hidden md:table-cell`}>{a.two_step_at ? "Yes" : "No"}</td>
                  <td className={`${td} hidden text-right tabular-nums md:table-cell`}>{a.business_count}</td>
                  <td className={`${td} hidden md:table-cell`}><StatusBadge status={a.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager base={BASE} page={page} total={total} shown={rows.length} q={q} filter={filter} />
    </div>
  );
}

export default function AccountsPage({ searchParams }: Props) {
  return <AdminPage title="Accounts" intro="Everyone who has signed up."><Accounts searchParams={searchParams} /></AdminPage>;
}
