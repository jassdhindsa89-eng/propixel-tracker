import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import type { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/auth";
import { ADMIN_PREFIX, type AccountStatus, type ActivityRow, type SignupMode, type StepKey, type StepTimes } from "@/lib/admin-rules";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Asks the database, which checks platform_admins, account status and two-step. Any error means no. */
export async function isPlatformAdmin(supabase: Pick<Supabase, "rpc">): Promise<boolean> {
  const { data, error } = await supabase.rpc("is_platform_admin");
  return !error && data === true;
}

/**
 * Server-side guard for every /admin page and action. Someone who isn't fully
 * signed in goes to /login or /mfa; anyone else who isn't an admin gets the
 * normal 404. The proxy already did both, with a real 404 status and the exact
 * page to come back to (a page here can't see its own address, so this returns
 * to /admin). This is the check that counts, and each admin_* database function
 * checks again.
 */
export const requireAdmin = cache(async () => {
  const session = await requireSession({ next: ADMIN_PREFIX });
  if (!(await isPlatformAdmin(session.supabase))) notFound();
  return session;
});

/** Calls one admin_* read. A failure shows the admin error page, never an empty result. */
async function read<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(`${name} failed: ${error.code}`);
  return data as T;
}

export type AccountRow = StepTimes & {
  user_id: string;
  email: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  status: AccountStatus;
  status_changed_at: string | null;
  business_count: number;
  next_step: StepKey | null;
  waiting_since: string | null;
  is_stuck: boolean;
};
type Short<T> = { count: number; first: T[] };

export type AdminOverview = {
  accounts: {
    total: number; new_7d: number; new_30d: number; active_7d: number; active_30d: number;
    steps: Record<StepKey, number>;
    waiting: Short<{ id: string; email: string | null; since: string }>;
    stuck: Short<{ id: string; email: string | null; since: string; next_step: StepKey }>;
  };
  totals: { businesses: number; documents_read: number; invoices: number; invoice_emails: number; ai_tokens: number; storage_bytes: number };
  days: { day: string; signups: number; documents: number; invoices: number; emails: number }[];
  failed_reads: Short<{ id: string; name: string; count: number }>;
  lockouts: Short<{ id: string; email: string | null; places_locked: number; travel_blocks: number }>;
  signup_mode: SignupMode;
};
export const getOverview = () => read<AdminOverview>("admin_overview");

type Page = { q: string; offset: number; limit: number };
export const listAccounts = (p: Page & { filter: string }) =>
  read<{ total: number; counts: Record<string, number>; rows: AccountRow[] }>("admin_list_accounts", {
    p_search: p.q, p_filter: p.filter, p_limit: p.limit, p_offset: p.offset,
  });

export type AccountDetail = AccountRow & {
  admin_note: string;
  is_self: boolean;
  is_admin: boolean;
  businesses: { id: string; name: string; role: "owner" | "member" }[];
  activity: ActivityRow[];
};
export const getAccount = (userId: string) => read<AccountDetail | null>("admin_get_account", { p_user_id: userId });

export type BusinessRow = {
  id: string; name: string; province: string; created_at: string; last_activity_at: string; members: number;
  owners: { id: string; email: string | null }[];
  documents: number; expenses: number; invoices: number; clients: number; trips: number;
};
export const listBusinesses = (p: Page) =>
  read<{ total: number; rows: BusinessRow[] }>("admin_list_businesses", { p_search: p.q, p_limit: p.limit, p_offset: p.offset });

export type SystemHealth = {
  documents: { uploaded: number; rejected: number; unreadable: number; unfinished: number };
  sign_in: { failures_1d: number; lockouts_1d: number; locked_now: number; travel_blocks_30d: number; new_country_30d: number };
  ai_days: { day: string; tokens: number; reads: number }[];
  ai_businesses: { id: string; name: string; tokens: number; reads: number }[];
  storage_bytes: number;
  storage_businesses: { id: string; name: string; bytes: number }[];
};
export const getSystemHealth = () => read<SystemHealth>("admin_system_health");

/** Time for the smallest possible admin question to get to the database and back. */
export async function databaseResponseMs(): Promise<number> {
  await requireAdmin();
  const start = performance.now();
  await read("admin_get_settings");
  return Math.round(performance.now() - start);
}

export const getSettings = () => read<{ signup_mode: SignupMode }>("admin_get_settings");
export const listActivity = (p: Omit<Page, "q">) =>
  read<{ total: number; rows: ActivityRow[] }>("admin_list_activity", { p_limit: p.limit, p_offset: p.offset });
