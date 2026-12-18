import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { allocateTrips, mileageLogbookCsv, type LogbookCsvRow } from "@/lib/cra-mileage";
import { MILEAGE_COLUMNS, normalizeTrip, toCalcTrip } from "@/lib/mileage";

const Query = z.object({ year: z.string().regex(/^\d{4}$/) });

export async function GET(req: NextRequest, ctx: RouteContext<"/app/b/[businessId]/mileage/export">) {
  const { businessId } = await ctx.params;
  const q = Query.safeParse({ year: req.nextUrl.searchParams.get("year") ?? "" });
  if (!z.uuid().safeParse(businessId).success || !q.success) return new NextResponse("Bad request", { status: 400 });
  const { supabase } = await requireUser();
  const { data: biz } = await supabase.from("businesses").select("name, province").eq("id", businessId).single();
  if (!biz) return new NextResponse("Not found", { status: 404 });

  const { year } = q.data;
  const { data } = await supabase
    .from("mileage_trips")
    .select(MILEAGE_COLUMNS)
    .eq("business_id", businessId)
    .gte("trip_date", `${year}-01-01`)
    .lte("trip_date", `${year}-12-31`)
    .order("trip_date", { ascending: true })
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(8000);
  const trips = (data ?? []).map((row) => normalizeTrip(row as Record<string, unknown>));
  const byId = new Map(trips.map((t) => [t.id, t]));
  const rows: LogbookCsvRow[] = allocateTrips(trips.map(toCalcTrip), biz.province).map((a) => {
    const t = byId.get(a.id)!;
    return {
      tripDate: t.trip_date,
      startLocation: t.start_location,
      endLocation: t.end_location,
      purpose: t.purpose,
      vehicle: t.vehicle_label ?? "",
      odometerStart: t.odometer_start,
      odometerEnd: t.odometer_end,
      distanceKm: a.distanceKm,
      cumulativeKmAfter: a.cumulativeKmAfter,
      tier1Km: a.tier1Km,
      tier2Km: a.tier2Km,
      tier1Rate: a.tier1Rate,
      tier2Rate: a.tier2Rate,
      deductibleAmount: a.deductibleAmount,
      notes: t.notes ?? "",
    };
  });
  const base = `${biz.name.replace(/[^\w -]+/g, "").trim() || "mileage"} mileage logbook ${year}`;
  const body = "﻿" + mileageLogbookCsv(rows);
  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${base}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
