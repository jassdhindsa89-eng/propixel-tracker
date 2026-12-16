import "server-only";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireUser } from "./auth";
import { todayIn } from "./business";

/** Common start of a business page: signed-in user, business they belong to (RLS), today there. */
export async function loadBusiness(businessId: string, columns = "id, name, province") {
  if (!z.uuid().safeParse(businessId).success) notFound();
  const { supabase, userId } = await requireUser();
  const { data } = await supabase.from("businesses").select(columns).eq("id", businessId).single();
  if (!data) notFound();
  const biz = data as unknown as { id: string; name: string; province: string } & Record<string, unknown>;
  return { supabase, userId, biz, today: todayIn(biz.province) };
}
