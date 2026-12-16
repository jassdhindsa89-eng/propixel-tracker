import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { todayIn } from "@/lib/business";
import { CATEGORIES } from "@/lib/documents";
import { EXPENSE_COLUMNS, type Expense } from "@/lib/expenses";
import { pickYear } from "@/lib/year";
import { Ledger } from "./ledger";
import { AddExpense } from "./add-expense";
import { UploadForm } from "../documents/upload-form";

type Props = PageProps<"/app/b/[businessId]/expenses">;

async function Expenses({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { businessId } = await params;
  if (!z.uuid().safeParse(businessId).success) notFound();
  const { supabase } = await requireUser();
  const { data: biz } = await supabase.from("businesses").select("id, name, province").eq("id", businessId).single();
  if (!biz) notFound();
  const today = todayIn(biz.province);
  const year = pickYear((await searchParams).year, today.slice(0, 4));

  const { data } = await supabase
    .from("expenses")
    .select(EXPENSE_COLUMNS)
    .eq("business_id", businessId)
    .gte("expense_date", `${year}-01-01`)
    .lte("expense_date", `${year}-12-31`)
    .order("expense_date", { ascending: false })
    .limit(5000);
  const rows = (data ?? []) as Expense[];
  const base = `/app/b/${businessId}/expenses`;
  const thisYear = +today.slice(0, 4);
  const years = [thisYear, thisYear - 1, thisYear - 2].map(String);

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 p-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Expenses</h1>
          <p className="text-slate-600">Every receipt you save lands here, plus anything you add or import.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <nav aria-label="Year" className="flex gap-1 rounded-xl bg-slate-100 p-1">
            {years.map((y) => (
              <Link key={y} href={`${base}?year=${y}`} aria-current={y === year ? "page" : undefined}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${y === year ? "bg-white shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
                {y}
              </Link>
            ))}
          </nav>
          <a href={`${base}/export?year=${year}&format=xlsx`} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium transition hover:border-sky-600">Excel</a>
          <a href={`${base}/export?year=${year}&format=csv`} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium transition hover:border-sky-600">CSV</a>
          <Link href={`${base}/import`} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium transition hover:border-sky-600">Import</Link>
        </div>
      </header>
      <UploadForm businessId={businessId} />
      <AddExpense businessId={businessId} categories={[...CATEGORIES]} today={today} />
      <Ledger businessId={businessId} rows={rows} year={year} />
    </main>
  );
}

export default function ExpensesPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-6xl p-6"><div className="h-8 w-40 animate-pulse rounded bg-slate-200" /></main>}>
      <Expenses params={params} searchParams={searchParams} />
    </Suspense>
  );
}
