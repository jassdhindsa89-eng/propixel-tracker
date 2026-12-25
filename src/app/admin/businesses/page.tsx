import Link from "next/link";
import { listBusinesses, type BusinessRow } from "@/lib/admin";
import { listParams, PAGE_SIZE, plural } from "@/lib/admin-rules";
import { AdminPage, Empty, Pager, Search, tableBox, td, th, When } from "../ui";

export const metadata = { title: "Businesses" };
type Props = PageProps<"/admin/businesses">;
const BASE = "/admin/businesses";

function Owners({ owners }: { owners: BusinessRow["owners"] }) {
  if (owners.length === 0) return <>No owner</>;
  return owners.map((o) => <Link key={o.id} href={`/admin/accounts/${o.id}`} className="block break-all text-sky-700 hover:underline">{o.email ?? "No email"}</Link>);
}

/** Counts only. What is in the records is never loaded. */
function records(b: BusinessRow): string {
  const parts = [
    b.documents && plural(b.documents, "document"), b.expenses && plural(b.expenses, "expense"), b.invoices && plural(b.invoices, "invoice"),
    b.clients && plural(b.clients, "client"), b.trips && plural(b.trips, "trip"),
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : "Nothing yet";
}

async function Businesses({ searchParams }: Pick<Props, "searchParams">) {
  const { q, page, offset } = listParams(await searchParams, [["all", "All"]]);
  const { rows, total } = await listBusinesses({ q, offset, limit: PAGE_SIZE });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-slate-600">{plural(total, "business", "businesses")}</p>
        <Search base={BASE} q={q} label="Search by name or owner" />
      </div>
      {rows.length === 0 ? <Empty>{q ? `No businesses match “${q}”.` : "No businesses yet."}</Empty> : (
        <div className={tableBox}>
          <table className="w-full text-sm">
            <thead className="hidden bg-slate-50 text-left text-slate-600 md:table-header-group">
              <tr>
                <th className={th}>Name</th><th className={th}>Province</th><th className={th}>Owner</th><th className={th}>Created</th>
                <th className={`${th} text-right`}>Members</th><th className={th}>Records</th><th className={th}>Last activity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50">
                  <td className={td}>
                    <span className="break-words font-medium">{b.name}</span>
                    <div className="mt-1 space-y-0.5 text-slate-600 md:hidden">
                      <Owners owners={b.owners} />
                      <div>{b.province}, created <When at={b.created_at} />, {plural(b.members, "member")}</div>
                      <div>{records(b)}</div>
                      <div>Last activity <When at={b.last_activity_at} /></div>
                    </div>
                  </td>
                  <td className={`${td} hidden md:table-cell`}>{b.province}</td>
                  <td className={`${td} hidden min-w-52 md:table-cell`}><Owners owners={b.owners} /></td>
                  <td className={`${td} hidden md:table-cell`}><When at={b.created_at} /></td>
                  <td className={`${td} hidden text-right tabular-nums md:table-cell`}>{b.members}</td>
                  <td className={`${td} hidden text-slate-600 md:table-cell`}>{records(b)}</td>
                  <td className={`${td} hidden md:table-cell`}><When at={b.last_activity_at} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager base={BASE} page={page} total={total} shown={rows.length} q={q} />
    </div>
  );
}

export default function BusinessesPage({ searchParams }: Props) {
  return <AdminPage title="Businesses" intro="Counts only. What customers keep in their records isn't shown here."><Businesses searchParams={searchParams} /></AdminPage>;
}
