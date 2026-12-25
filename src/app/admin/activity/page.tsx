import { listActivity } from "@/lib/admin";
import { listParams, PAGE_SIZE } from "@/lib/admin-rules";
import { AdminPage, Pager } from "../ui";
import { ActivityList } from "./activity-list";

export const metadata = { title: "Activity log" };
type Props = PageProps<"/admin/activity">;

async function Activity({ searchParams }: Pick<Props, "searchParams">) {
  const { page, offset } = listParams(await searchParams, [["all", "All"]]);
  const { rows, total } = await listActivity({ offset, limit: PAGE_SIZE });
  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-slate-200 bg-white p-4"><ActivityList rows={rows} empty="No admin has changed anything yet." /></div>
      <Pager base="/admin/activity" page={page} total={total} shown={rows.length} />
    </div>
  );
}

export default function ActivityPage({ searchParams }: Props) {
  return <AdminPage title="Activity log" intro="Every change an admin makes. Entries can't be edited or deleted."><Activity searchParams={searchParams} /></AdminPage>;
}
