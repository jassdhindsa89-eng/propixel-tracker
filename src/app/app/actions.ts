"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { NewBusiness } from "@/lib/business";

export type CreateState = { error?: string; ok?: boolean };

export async function createBusiness(_prev: CreateState, form: FormData): Promise<CreateState> {
  const { supabase } = await requireUser();
  const parsed = NewBusiness.safeParse({
    name: form.get("name"),
    kind: form.get("kind"),
    province: form.get("province"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const { data: id, error } = await supabase.rpc("create_business", {
    p_name: parsed.data.name,
    p_kind: parsed.data.kind,
    p_province: parsed.data.province,
  });
  if (error) return { error: error.code === "54000" ? "You've reached the limit of 10 businesses." : "Could not create the business." };
  revalidatePath("/app");
  redirect(`/app/b/${id}`);
}
