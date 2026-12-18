import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { PRODUCT_NAME } from "@/lib/brand";
import { EXPENSE_COLUMNS, itcCents, safeCell, summarize, type Expense } from "@/lib/expenses";
import { buildXlsx, type Cell } from "@/lib/xlsx";

const Query = z.object({ year: z.string().regex(/^\d{4}$/), format: z.enum(["csv", "xlsx"]) });
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const HEAD = ["Date", "Vendor", "Category", "Description", "Currency", "Subtotal", "GST", "HST", "PST", "QST", "Tip", "Total", "ITC claimable", "Payment method", "Notes", "Source"];

export async function GET(req: NextRequest, ctx: RouteContext<"/app/b/[businessId]/expenses/export">) {
  const { businessId } = await ctx.params;
  const q = Query.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!z.uuid().safeParse(businessId).success || !q.success) return new NextResponse("Bad request", { status: 400 });
  const { supabase } = await requireUser();
  const { data: biz } = await supabase.from("businesses").select("name").eq("id", businessId).single();
  if (!biz) return new NextResponse("Not found", { status: 404 });
  const { year, format } = q.data;
  const { data } = await supabase
    .from("expenses")
    .select(EXPENSE_COLUMNS)
    .eq("business_id", businessId)
    .gte("expense_date", `${year}-01-01`)
    .lte("expense_date", `${year}-12-31`)
    .order("expense_date")
    .limit(20000);
  const rows = (data ?? []) as Expense[];
  const base = `${biz.name.replace(/[^\w -]+/g, "").trim() || "expenses"} expenses ${year}`;
  const headers = (type: string, ext: string) => ({
    "Content-Type": type,
    "Content-Disposition": `attachment; filename="${base}.${ext}"`,
    "Cache-Control": "private, no-store",
  });
  const d = (c: number | null) => (c === null ? null : c / 100);

  if (format === "csv") {
    const quote = (v: string | number | null) => {
      const s = v === null ? "" : typeof v === "number" ? v.toFixed(2) : safeCell(v);
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [HEAD, ...rows.map((e) => [
      e.expense_date, e.vendor, e.category, e.description, e.currency, d(e.subtotal_cents), d(e.gst_cents), d(e.hst_cents),
      d(e.pst_cents), d(e.qst_cents), d(e.tip_cents), d(e.total_cents), d(itcCents(e)), e.payment_method, e.notes, e.source,
    ])].map((r) => r.map(quote).join(","));
    return new NextResponse("﻿" + lines.join("\r\n") + "\r\n", { headers: headers("text/csv; charset=utf-8", "csv") });
  }

  const m = (c: number | null): Cell => (c === null ? null : { v: c / 100, fmt: "money" });
  const s = summarize(rows);
  const xlsx = buildXlsx([
    {
      name: "Ledger",
      widths: [12, 28, 26, 34, 9, 12, 10, 10, 10, 10, 10, 12, 13, 18, 30, 10],
      rows: [HEAD, ...rows.map((e): Cell[] => [
        { v: e.expense_date, fmt: "date" }, e.vendor, e.category, e.description, e.currency, m(e.subtotal_cents), m(e.gst_cents), m(e.hst_cents),
        m(e.pst_cents), m(e.qst_cents), m(e.tip_cents), m(e.total_cents), m(itcCents(e)), e.payment_method, e.notes, e.source,
      ])],
    },
    {
      name: "By category",
      widths: [30, ...MONTHS.map(() => 11), 13, 13, 13, 11],
      rows: [
        ["Category", ...MONTHS, "Total", "GST/HST paid", "ITC claimable", "PST paid"],
        ...s.categories.map((c): Cell[] => [c.category, ...c.months.map((x) => m(x)), m(c.total), m(c.gstHst), m(c.itc), m(c.pst)]),
        ["Total", ...s.months.map((x) => m(x.total)), m(s.all.total), m(s.all.gstHst), m(s.all.itc), m(s.all.pst)],
      ],
    },
    {
      name: "Notes",
      widths: [100],
      rows: [
        [`${biz.name}: expenses for ${year}`],
        ["Summary totals include CAD rows only. Convert foreign-currency rows to CAD in the app first."],
        ["ITC claimable = GST + HST, with Meals & entertainment limited to 50%. An estimate for your accountant, not a filing."],
        [`Exported ${new Date().toISOString().slice(0, 10)} from ${PRODUCT_NAME}.`],
      ],
    },
  ]);
  return new NextResponse(Buffer.from(xlsx), { headers: headers("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx") });
}
