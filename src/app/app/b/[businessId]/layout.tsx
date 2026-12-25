import { Suspense } from "react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { isPlatformAdmin } from "@/lib/admin";
import { requireUser } from "@/lib/auth";
import { Shell, ShellSkeleton } from "./shell";

async function WithShell({ params, children }: { params: LayoutProps<"/app/b/[businessId]">["params"]; children: React.ReactNode }) {
  const { businessId } = await params;
  if (!z.uuid().safeParse(businessId).success) notFound();
  const { supabase, email } = await requireUser();
  // RLS returns only businesses this user belongs to.
  const [{ data: businesses }, isAdmin] = await Promise.all([
    supabase.from("businesses").select("id, name, kind, province").order("name"),
    isPlatformAdmin(supabase),
  ]);
  const current = businesses?.find((b) => b.id === businessId);
  if (!current) notFound();
  return (
    <Shell businesses={businesses ?? []} current={current} email={email} isAdmin={isAdmin}>
      {children}
    </Shell>
  );
}

export default function BusinessLayout({ params, children }: LayoutProps<"/app/b/[businessId]">) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <WithShell params={params}>{children}</WithShell>
    </Suspense>
  );
}
