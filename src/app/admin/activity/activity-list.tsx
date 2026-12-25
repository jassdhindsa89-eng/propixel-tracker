import Link from "next/link";
import { activityText, showDateTime, type ActivityRow } from "@/lib/admin-rules";

export function ActivityList({ rows, empty }: { rows: ActivityRow[]; empty: string }) {
  if (rows.length === 0) return <p className="text-sm text-slate-600">{empty}</p>;
  return (
    <ul className="divide-y divide-slate-100 text-sm">
      {rows.map((a) => (
        <li key={a.id} className="flex flex-col gap-x-6 gap-y-0.5 py-3 first:pt-0 last:pb-0 sm:flex-row">
          <span className="min-w-0 flex-1 break-words">
            {a.target_user_id
              ? <Link href={`/admin/accounts/${a.target_user_id}`} className="font-medium hover:underline">{activityText(a)}</Link>
              : <span className="font-medium">{activityText(a)}</span>}
            <span className="block break-all text-slate-600">by {a.actor_email ?? "someone working directly in the database"}</span>
          </span>
          <time dateTime={a.created_at} className="shrink-0 text-slate-500">{showDateTime(a.created_at)}</time>
        </li>
      ))}
    </ul>
  );
}
