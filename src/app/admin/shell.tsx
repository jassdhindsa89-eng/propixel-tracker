"use client";
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BuiltBy, Wordmark } from "@/components/brand";
import {
  BuildingIcon, ClockIcon, CloseIcon, GearIcon, HomeIcon, LogoutIcon, MenuIcon, PulseIcon, StepsIcon, UsersIcon,
} from "@/components/icons";

const ITEMS = [
  { href: "/admin", label: "Overview", icon: HomeIcon },
  { href: "/admin/accounts", label: "Accounts", icon: UsersIcon },
  { href: "/admin/onboarding", label: "Onboarding", icon: StepsIcon },
  { href: "/admin/businesses", label: "Businesses", icon: BuildingIcon },
  { href: "/admin/health", label: "System health", icon: PulseIcon },
  { href: "/admin/settings", label: "Settings", icon: GearIcon },
  { href: "/admin/activity", label: "Activity log", icon: ClockIcon },
];

function Sidebar({ email, onNavigate }: { email: string; onNavigate?: () => void }) {
  const path = usePathname();
  return (
    <div className="flex h-full flex-col overflow-y-auto p-3">
      <div className="px-2 pt-1">
        <Wordmark href="/admin" />
        <p className="mt-2 text-xs font-medium uppercase tracking-wide text-slate-500">Admin</p>
      </div>
      <nav className="mt-4 flex-1 space-y-1" aria-label="Admin sections">
        {ITEMS.map(({ href, label, icon: Icon }) => {
          const active = href === "/admin" ? path === href : path === href || path.startsWith(`${href}/`);
          return (
            <Link key={href} href={href} onClick={onNavigate} aria-current={active ? "page" : undefined}
              className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${active ? "bg-sky-50 text-sky-800" : "text-slate-700 hover:bg-slate-100"}`}>
              <Icon className={active ? "text-sky-700" : "text-slate-400"} /> {label}
            </Link>
          );
        })}
      </nav>
      <div className="space-y-1 border-t border-slate-100 pt-3">
        <p className="truncate px-3 text-xs text-slate-500" title={email}>{email}</p>
        <Link href="/app" onClick={onNavigate} className="block rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">Back to my businesses</Link>
        <form action="/auth/signout" method="post">
          <button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-100"><LogoutIcon /> Sign out</button>
        </form>
      </div>
      <BuiltBy className="px-3 pt-3" />
    </div>
  );
}

export function AdminShell({ email, children }: { email: string; children: React.ReactNode }) {
  const [drawer, setDrawer] = useState(false);
  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 border-r border-slate-200 bg-white lg:block print:hidden">
        <Sidebar email={email} />
      </aside>
      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button aria-label="Close menu" className="absolute inset-0 bg-slate-900/30" onClick={() => setDrawer(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 animate-[pop_150ms_ease-out] bg-white shadow-xl">
            <button aria-label="Close menu" onClick={() => setDrawer(false)} className="absolute right-2 top-2 z-10 rounded-lg p-2 text-slate-500 hover:bg-slate-100"><CloseIcon /></button>
            <Sidebar email={email} onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="sticky top-0 z-20 flex items-center gap-2 border-b border-slate-200 bg-white/95 px-3 py-2 backdrop-blur lg:hidden print:hidden">
          <button type="button" aria-label="Open menu" onClick={() => setDrawer(true)} className="grid size-11 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-slate-100"><MenuIcon /></button>
          <Wordmark href="/admin" />
          <span className="ml-auto pr-2 text-xs font-medium uppercase tracking-wide text-slate-500">Admin</span>
        </div>
        {children}
      </div>
    </div>
  );
}
