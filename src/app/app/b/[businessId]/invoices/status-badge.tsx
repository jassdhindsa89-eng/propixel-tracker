import type { InvoiceState } from "@/lib/invoices";

const S: Record<InvoiceState, [string, string]> = {
  draft: ["Draft", "bg-slate-100 text-slate-700"],
  outstanding: ["Sent", "bg-sky-100 text-sky-800"],
  overdue: ["Overdue", "bg-red-100 text-red-700"],
  paid: ["Paid", "bg-emerald-100 text-emerald-800"],
  void: ["Void", "bg-slate-100 text-slate-500 line-through"],
};
export function StatusBadge({ state }: { state: InvoiceState }) {
  const [label, cls] = S[state];
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>{label}</span>;
}
