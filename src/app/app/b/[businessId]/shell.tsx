"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BuiltBy, Mark, Wordmark } from "@/components/brand";
import { PRODUCT_NAME } from "@/lib/brand";
import { Menu, menuItem } from "@/components/menu";
import {
  CarIcon, ChartIcon, CheckIcon, GearIcon, UsersIcon, ChevronDown, CloseIcon, DocIcon, HomeIcon, InvoiceIcon, LogoutIcon, MenuIcon, PlusIcon, ReceiptIcon,
} from "@/components/icons";

type Business = { id: string; name: string; kind: string; province: string };

const KIND_SHORT: Record<string, string> = { corporation: "Corporation", sole_proprietor: "Sole proprietor", partnership: "Partnership" };

function Avatar({ name, className = "" }: { name: string; className?: string }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
  return <span className={`grid size-9 shrink-0 place-items-center rounded-lg bg-sky-700 text-sm font-semibold text-white ${className}`}>{initials}</span>;
}

function BusinessSwitcher({ businesses, current }: { businesses: Business[]; current: Business }) {
  return (
    <Menu
      button={(open) => (
        <span className={`flex items-center gap-3 rounded-xl p-2 text-left transition hover:bg-slate-100 ${open ? "bg-slate-100" : ""}`}>
          <Avatar name={current.name} />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">{current.name}</span>
            <span className="block truncate text-xs text-slate-500">{KIND_SHORT[current.kind] ?? current.kind} · {current.province}</span>
          </span>
          <ChevronDown className={`text-slate-400 transition ${open ? "rotate-180" : ""}`} />
        </span>
      )}
    >
      {(close) => (
        <>
          <p className="px-3 pb-1 pt-2 text-xs font-medium uppercase tracking-wide text-slate-500">Your businesses</p>
          {businesses.map((b) => (
            <Link key={b.id} href={`/app/b/${b.id}`} role="menuitem" onClick={close} className={menuItem}>
              <Avatar name={b.name} className="size-7 text-xs" />
              <span className="min-w-0 flex-1 truncate">{b.name}</span>
              {b.id === current.id && <CheckIcon className="text-sky-700" />}
            </Link>
          ))}
          <div className="my-1 border-t border-slate-100" />
          <Link href="/app/new" role="menuitem" onClick={close} className={menuItem}>
            <PlusIcon /> Add a business
          </Link>
        </>
      )}
    </Menu>
  );
}

function UserMenu({ email }: { email: string }) {
  return (
    <Menu
      up
      button={() => (
        <span className="flex items-center gap-3 rounded-xl p-2 text-left transition hover:bg-slate-100">
          <span className="grid size-8 place-items-center rounded-full bg-slate-200 text-xs font-semibold text-slate-700">{email.slice(0, 1).toUpperCase() || "?"}</span>
          <span className="min-w-0 flex-1 truncate text-sm text-slate-600">{email}</span>
        </span>
      )}
    >
      {() => (
        <form action="/auth/signout" method="post">
          <button role="menuitem" className={menuItem}><LogoutIcon /> Sign out</button>
        </form>
      )}
    </Menu>
  );
}

function Nav({ base, onNavigate }: { base: string; onNavigate?: () => void }) {
  const path = usePathname();
  const items = [
    { href: base, label: "Overview", icon: HomeIcon, active: path === base },
    { href: `${base}/documents`, label: "Documents", icon: DocIcon, active: path.startsWith(`${base}/documents`) },
    { href: `${base}/expenses`, label: "Expenses", icon: ReceiptIcon, active: path.startsWith(`${base}/expenses`) },
    { href: `${base}/invoices`, label: "Invoices", icon: InvoiceIcon, active: path.startsWith(`${base}/invoices`) },
    { href: `${base}/clients`, label: "Clients", icon: UsersIcon, active: path.startsWith(`${base}/clients`) },
    { href: `${base}/reports`, label: "Reports", icon: ChartIcon, active: path.startsWith(`${base}/reports`) },
    { href: `${base}/settings`, label: "Business details", icon: GearIcon, active: path.startsWith(`${base}/settings`) },
  ];
  const soon = [
    { label: "Mileage", icon: CarIcon },
  ];
  return (
    <nav className="space-y-1" aria-label="Sections">
      {items.map(({ href, label, icon: Icon, active }) => (
        <Link
          key={href}
          href={href}
          onClick={onNavigate}
          aria-current={active ? "page" : undefined}
          className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
            active ? "bg-sky-50 text-sky-800" : "text-slate-700 hover:bg-slate-100"
          }`}
        >
          <Icon className={active ? "text-sky-700" : "text-slate-400"} /> {label}
        </Link>
      ))}
      {soon.map(({ label, icon: Icon }) => (
        <span key={label} className="flex cursor-default items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-400" title="Coming soon">
          <Icon /> {label}
          <span className="ml-auto rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-500">Soon</span>
        </span>
      ))}
    </nav>
  );
}

function Sidebar({ businesses, current, email, onNavigate }: { businesses: Business[]; current: Business; email: string; onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col p-3">
      <div className="px-2 pt-1">
        <Wordmark href="/app" />
      </div>
      <div className="mt-4">
        <BusinessSwitcher businesses={businesses} current={current} />
      </div>
      <div className="mt-6 flex-1">
        <Nav base={`/app/b/${current.id}`} onNavigate={onNavigate} />
      </div>
      <UserMenu email={email} />
      <BuiltBy className="px-2 pt-3" />
    </div>
  );
}

export function Shell({ businesses, current, email, children }: { businesses: Business[]; current: Business; email: string; children: React.ReactNode }) {
  const [drawer, setDrawer] = useState(false);
  const path = usePathname();
  const onSettings = path.includes("/settings");
  // Remember the last business so /app opens it next time. Not sensitive:
  // the server re-checks membership before using it.
  useEffect(() => {
    document.cookie = `pp_last_biz=${current.id}; path=/app; max-age=31536000; samesite=lax; secure`;
  }, [current.id]);

  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 border-r border-slate-200 bg-white lg:block print:hidden">
        <Sidebar businesses={businesses} current={current} email={email} />
      </aside>

      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button aria-label="Close menu" className="absolute inset-0 bg-slate-900/30" onClick={() => setDrawer(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-white shadow-xl animate-[pop_150ms_ease-out]">
            <button aria-label="Close menu" onClick={() => setDrawer(false)} className="absolute right-2 top-2 rounded-lg p-2 text-slate-500 hover:bg-slate-100">
              <CloseIcon />
            </button>
            <div className="h-full pt-10">
              <Sidebar businesses={businesses} current={current} email={email} onNavigate={() => setDrawer(false)} />
            </div>
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur lg:hidden print:hidden">
          <button aria-label="Open menu" onClick={() => setDrawer(true)} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100">
            <MenuIcon />
          </button>
          <Link href={`/app/b/${current.id}`} className="flex min-w-0 items-center gap-2 font-semibold tracking-tight">
            <Mark className="size-7" />
            <span className="truncate">{PRODUCT_NAME}</span>
          </Link>
        </header>
        <div className="flex-1">{children}</div>
        {!onSettings && (
          <footer className="border-t border-slate-200 px-4 py-3 lg:hidden print:hidden">
            <BuiltBy />
          </footer>
        )}
      </div>
    </div>
  );
}

export function ShellSkeleton() {
  return (
    <div className="flex min-h-dvh">
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white p-3 lg:block">
        <div className="mx-2 h-8 w-36 animate-pulse rounded-lg bg-slate-100" />
        <div className="mt-4 h-12 animate-pulse rounded-xl bg-slate-100" />
        <div className="mt-6 space-y-2">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-9 animate-pulse rounded-lg bg-slate-100" />)}</div>
      </aside>
      <div className="flex-1 p-6"><div className="h-8 w-48 animate-pulse rounded bg-slate-200" /></div>
    </div>
  );
}
