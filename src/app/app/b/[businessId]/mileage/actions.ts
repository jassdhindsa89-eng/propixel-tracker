"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { MILEAGE_FIELDS, parseMileage } from "@/lib/mileage";

const Id = z.uuid();
export type TripState = { error?: string; fieldErrors?: Record<string, string>; ok?: number };

function refresh(businessId: string) {
  for (const p of ["", "/mileage", "/reports"]) revalidatePath(`/app/b/${businessId}${p}`);
}

function saveError(error: { code?: string }): string {
  if (error.code === "23514") return "Check the distance, odometer and purpose.";
  if (error.code === "23503") return "That client isn't in this business.";
  if (error.code === "42501") return "You can't change that trip.";
  return "Could not save the trip.";
}

export async function saveTrip(businessId: string, tripId: string | null, _prev: TripState, form: FormData): Promise<TripState> {
  if (!Id.safeParse(businessId).success) return { error: "Business not found." };
  if (tripId !== null && !Id.safeParse(tripId).success) return { error: "That trip is no longer there." };
  const { supabase } = await requireUser();
  const parsed = parseMileage(Object.fromEntries(MILEAGE_FIELDS.map((k) => [k, String(form.get(k) ?? "")])));
  if (!parsed.ok) return { error: "Some fields need fixing.", fieldErrors: parsed.fieldErrors };

  // user_id is stamped in the database from the signed-in user. RLS checks membership.
  const row = { ...parsed.data, business_id: businessId };
  if (tripId) {
    const { data, error } = await supabase.from("mileage_trips").update(row).eq("id", tripId).eq("business_id", businessId).select("id");
    if (error) return { error: saveError(error) };
    if (!data?.length) return { error: "That trip is no longer there." };
  } else {
    const { error } = await supabase.from("mileage_trips").insert(row);
    if (error) return { error: saveError(error) };
  }
  refresh(businessId);
  return { ok: Date.now() };
}

export async function deleteTrip(businessId: string, tripId: string): Promise<void> {
  if (!Id.safeParse(businessId).success || !Id.safeParse(tripId).success) return;
  const { supabase } = await requireUser();
  await supabase.from("mileage_trips").delete().eq("id", tripId).eq("business_id", businessId);
  refresh(businessId);
}
