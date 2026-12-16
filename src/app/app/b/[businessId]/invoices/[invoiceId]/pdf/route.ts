import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { loadInvoiceDoc, payInvoiceOf, pdfFileName } from "@/lib/invoice-doc";
import { ensurePayLink } from "@/lib/stripe-pay";
import { invoicePdf } from "@/lib/pdf/invoice-pdf";

/** Downloads the invoice as a PDF, the same file that is emailed. */
export async function GET(_req: Request, ctx: RouteContext<"/app/b/[businessId]/invoices/[invoiceId]/pdf">) {
  const { businessId, invoiceId } = await ctx.params;
  if (!z.uuid().safeParse(businessId).success || !z.uuid().safeParse(invoiceId).success) return new NextResponse("Not found", { status: 404 });
  const { supabase } = await requireUser();
  const doc = await loadInvoiceDoc(supabase, businessId, invoiceId);
  if (!doc) return new NextResponse("Not found", { status: 404 });
  doc.payUrl = await ensurePayLink(supabase, businessId, payInvoiceOf(doc));
  const pdf = await invoicePdf(doc);
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${pdfFileName(doc)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
