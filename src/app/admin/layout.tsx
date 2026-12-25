import { Suspense } from "react";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin";
import { AdminShell } from "./shell";

export const metadata: Metadata = {
  title: { default: "Admin", template: "%s · Admin · LedgerRoll" },
  robots: { index: false, follow: false },
};

async function Guarded({ children }: { children: React.ReactNode }) {
  const { email } = await requireAdmin();
  return <AdminShell email={email}>{children}</AdminShell>;
}

/** Each page checks again through the function it loads its data with. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<div className="min-h-dvh" />}><Guarded>{children}</Guarded></Suspense>;
}
