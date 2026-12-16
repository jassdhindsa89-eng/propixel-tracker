"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { EXPENSE_FIELDS, ExpenseInput } from "@/lib/expenses";

const Id = z.uuid();
export type ExpenseState = { error?: string; fieldErrors?: Record<string, string>; ok?: number };

function refresh(businessId: string) {
  for (const p of ["", "/expenses", "/reports"]) revalidatePath(`/app/b/${businessId}${p}`);
}

export async function addExpense(businessId: string, _prev: ExpenseState, form: FormData): Promise<ExpenseState> {
  if (!Id.safeParse(businessId).success) return { error: "Business not found." };
  const { supabase } = await requireUser();
  const parsed = ExpenseInput.safeParse(Object.fromEntries(EXPENSE_FIELDS.map((k) => [k, String(form.get(k) ?? "")])));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0] ?? "")] ??= i.message;
    return { error: "Some fields need fixing.", fieldErrors };
  }
  // RLS checks membership; source is fixed here, never taken from the form.
  const { error } = await supabase.from("expenses").insert({ ...parsed.data, business_id: businessId, source: "manual" });
  if (error) return { error: "Could not save the expense." };
  refresh(businessId);
  return { ok: Date.now() };
}

export async function deleteExpense(businessId: string, expenseId: string): Promise<void> {
  if (!Id.safeParse(businessId).success || !Id.safeParse(expenseId).success) return;
  const { supabase } = await requireUser();
  // RLS only allows deleting manual and imported rows of the user's businesses.
  await supabase.from("expenses").delete().eq("id", expenseId).eq("business_id", businessId);
  refresh(businessId);
}

const MAX_IMPORT = 2000;
export type ImportResult = { ok: true; added: number; skipped: number } | { ok: false; error: string; rowErrors?: { row: number; message: string }[] };

/** Rows arrive as text from the browser and are validated here like a form. */
export async function importExpenses(businessId: string, rows: unknown): Promise<ImportResult> {
  if (!Id.safeParse(businessId).success) return { ok: false, error: "Business not found." };
  const list = z.array(z.record(z.string(), z.string().max(500))).max(MAX_IMPORT).safeParse(rows);
  if (!list.success) return { ok: false, error: `Send at most ${MAX_IMPORT} rows at a time.` };
  const { supabase } = await requireUser();

  const good: ExpenseInput[] = [];
  const rowErrors: { row: number; message: string }[] = [];
  list.data.forEach((r, i) => {
    const p = ExpenseInput.safeParse(r);
    if (p.success) good.push(p.data);
    else rowErrors.push({ row: i + 1, message: p.error.issues.map((x) => `${String(x.path[0])}: ${x.message}`).join("; ") });
  });
  if (rowErrors.length) return { ok: false, error: `${rowErrors.length} rows need fixing. Nothing was imported.`, rowErrors: rowErrors.slice(0, 20) };

  // Skip rows already in the ledger (same date, vendor and total), so a
  // second import of the same sheet adds nothing.
  const { data: existing } = await supabase.from("expenses").select("expense_date, vendor, total_cents").eq("business_id", businessId).limit(20000);
  const key = (d: string, v: string, t: number) => `${d}|${v.trim().toLowerCase()}|${t}`;
  const seen = new Set((existing ?? []).map((e) => key(e.expense_date, e.vendor, e.total_cents)));
  const fresh = good.filter((g) => {
    const k = key(g.expense_date, g.vendor, g.total_cents);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  if (fresh.length) {
    const { error } = await supabase.from("expenses").insert(fresh.map((g) => ({ ...g, business_id: businessId, source: "import" })));
    if (error) return { ok: false, error: "Could not import. Nothing was saved." };
  }
  refresh(businessId);
  return { ok: true, added: fresh.length, skipped: good.length - fresh.length };
}
