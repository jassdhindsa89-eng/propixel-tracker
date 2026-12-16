import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { todayIn } from "@/lib/business";
import { BUSINESS_DOC_COLUMNS, businessForDoc, type InvoiceDoc } from "@/lib/invoice-doc";
import { invoicePdf } from "@/lib/pdf/invoice-pdf";

/** A sample invoice in the saved design, so the owner can check how it looks. */
export async function GET(_req: Request, ctx: RouteContext<"/app/b/[businessId]/settings/design/preview">) {
  const { businessId } = await ctx.params;
  if (!z.uuid().safeParse(businessId).success) return new NextResponse("Not found", { status: 404 });
  const { supabase } = await requireUser();
  const { data: biz } = await supabase.from("businesses").select(`${BUSINESS_DOC_COLUMNS}, province`).eq("id", businessId).single();
  if (!biz) return new NextResponse("Not found", { status: 404 });
  const today = todayIn((biz as { province: string }).province);
  const due = new Date(Date.parse(today + "T12:00:00Z") + 30 * 86_400_000).toISOString().slice(0, 10);
  const doc: InvoiceDoc = {
    business: businessForDoc(biz as Record<string, unknown>),
    client: { name: "Sample Client Inc.", email: "accounts@example.com", address: "123 Main Street, Vancouver, BC V6B 1A1" },
    invoice: {
      id: "preview", number: "INV-SAMPLE", issue_date: today, due_date: due, status: "sent", province: "BC", provinceName: "British Columbia", notes: "",
      subtotal: 150000, gst: 7500, hst: 0, pst: 0, qst: 0, total: 157500, paid: 0, balance: 157500,
    },
    lines: [
      { description: "Managed IT services, monthly", quantity: 1, unit: 120000, amount: 120000, pstExempt: false },
      { description: "On-site support (hours)", quantity: 2, unit: 15000, amount: 30000, pstExempt: false },
    ],
  };
  const pdf = await invoicePdf(doc);
  return new NextResponse(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="invoice-preview.pdf"', "Cache-Control": "private, no-store" },
  });
}
