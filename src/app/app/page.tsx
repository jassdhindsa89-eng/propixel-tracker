import { Suspense } from "react";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BuiltBy, Wordmark } from "@/components/brand";
import { isPlatformAdmin } from "@/lib/admin";
import { requireUser } from "@/lib/auth";
import { NewBusinessForm } from "./new-business-form";

export const metadata = { title: "Welcome" };

async function Home() {
  const { supabase, email } = await requireUser();
  // RLS returns only businesses this user belongs to.
  const { data: businesses, error } = await supabase.from("businesses").select("id").order("name");
  if (businesses?.length) {
    const last = (await cookies()).get("pp_last_biz")?.value;
    const pick = businesses.find((b) => b.id === last) ?? businesses[0]!;
    redirect(`/app/b/${pick.id}`);
  }
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col space-y-6 p-6 pt-16">
      <Wordmark href="/app" />
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Welcome</h1>
        <form action="/auth/signout" method="post">
          <button className="text-sm text-slate-600 hover:underline" title={email}>Sign out</button>
        </form>
      </header>
      {error ? (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">Could not load your businesses.</p>
      ) : (
        <p className="text-slate-600">Add your business to get started. You can add more later from the menu.</p>
      )}
      <NewBusinessForm />
      {(await isPlatformAdmin(supabase)) && <Link href="/admin" className="text-sm text-sky-700 hover:underline">Open the admin dashboard</Link>}
      <BuiltBy className="mt-auto pt-10" />
    </main>
  );
}

export default function AppHome() {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-md p-6 text-slate-600">Loading…</main>}>
      <Home />
    </Suspense>
  );
}
