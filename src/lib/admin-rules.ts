import { z } from "zod";

/**
 * Rules and wording for the admin dashboard. Pure, so they are unit-tested
 * (admin-rules.test.ts). The database enforces the same rules in
 * supabase/migrations/20261225000000_admin_dashboard.sql; these decide what
 * to show, never what is allowed.
 */
export const ADMIN_PREFIX = "/admin";
export const isAdminPath = (path: string) => path === ADMIN_PREFIX || path.startsWith(ADMIN_PREFIX + "/");

// Account status ---------------------------------------------------------------

export const ACCOUNT_STATUSES = ["pending", "approved", "declined", "suspended"] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];
export const ACCOUNT_ACTIONS = ["approve", "decline", "suspend", "reactivate"] as const;
export type AccountAction = (typeof ACCOUNT_ACTIONS)[number];

export const STATUS_LABEL: Record<AccountStatus, string> = {
  pending: "Waiting for approval",
  approved: "Approved",
  declined: "Declined",
  suspended: "Suspended",
};

const ACTIONS: Record<AccountStatus, AccountAction[]> = {
  pending: ["approve", "decline"],
  approved: ["suspend"],
  declined: ["approve"],
  suspended: ["reactivate"],
};

/** The buttons to show for an account. You can't change your own. */
export function actionsFor(status: AccountStatus, isSelf: boolean): AccountAction[] {
  return isSelf ? [] : ACTIONS[status];
}

/** These take access away, so the admin confirms first. */
export const needsConfirmation = (action: AccountAction) => action === "decline" || action === "suspend";

export const AccountActionInput = z.object({ userId: z.uuid(), action: z.enum(ACCOUNT_ACTIONS) });
export const AccountNoteInput = z.object({
  userId: z.uuid(),
  note: z.string().trim().max(2000, "Keep the note under 2,000 characters."),
});
export const SIGNUP_MODES = ["open", "approval"] as const;
export type SignupMode = (typeof SIGNUP_MODES)[number];
export const SignupModeInput = z.enum(SIGNUP_MODES);
export const SIGNUP_MODE_LABEL: Record<SignupMode, string> = { open: "Open", approval: "Approval required" };

const ERRORS: Record<string, string> = {
  LR001: "You can't change your own account.",
  LR002: "This is the last admin, so the account has to stay active.",
  LR003: "This account's status has changed since you opened the page. Reload and try again.",
  P0002: "That account no longer exists.",
};
export const adminErrorMessage = (code: string | undefined) => ERRORS[code ?? ""] ?? "That didn't work. Nothing was changed.";

// Onboarding -------------------------------------------------------------------

export const ONBOARDING_STEPS = [
  { key: "email", label: "Email confirmed", column: "email_confirmed_at" },
  { key: "two_step", label: "Two-step set up", column: "two_step_at" },
  { key: "business", label: "First business", column: "first_business_at" },
  { key: "details", label: "Business details filled in", column: "details_at" },
  { key: "record", label: "First document or invoice", column: "first_record_at" },
] as const;
export type StepKey = (typeof ONBOARDING_STEPS)[number]["key"];
export type StepTimes = Record<(typeof ONBOARDING_STEPS)[number]["column"], string | null>;

/** Each step with whether it's done, and the first one that isn't (null when finished). */
export function onboarding(times: StepTimes) {
  const steps = ONBOARDING_STEPS.map((s) => ({ key: s.key, label: s.label, done: times[s.column] !== null }));
  return { steps, done: steps.filter((s) => s.done).length, next: steps.find((s) => !s.done) ?? null };
}

export const stepLabel = (key: string) => ONBOARDING_STEPS.find((s) => s.key === key)?.label ?? key;

/** "3 days", "5 hours": how long something has been waiting. */
export function duration(since: string, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(since).getTime()) / 60_000));
  const say = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  if (minutes < 60) return minutes < 1 ? "under a minute" : say(minutes, "minute");
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return say(hours, "hour");
  return say(Math.floor(hours / 24), "day");
}

/** One line on where an account is in onboarding. */
export function onboardingSummary(
  a: StepTimes & { status: AccountStatus; waiting_since: string | null; is_stuck: boolean },
  now: Date,
): { text: string; tone: "done" | "stuck" | "waiting" } {
  const { next } = onboarding(a);
  if (a.status === "declined" || a.status === "suspended") return { text: STATUS_LABEL[a.status], tone: "waiting" };
  if (!next) return { text: "Finished", tone: "done" };
  const wait = a.waiting_since ? ` for ${duration(a.waiting_since, now)}` : "";
  if (a.is_stuck) return { text: `Stuck${wait}`, tone: "stuck" };
  if (a.status === "pending" && next.key !== "email" && next.key !== "two_step") return { text: `Waiting for your approval${wait}`, tone: "waiting" };
  return { text: `In progress, waiting${wait}`, tone: "waiting" };
}

// Lists ------------------------------------------------------------------------

export const PAGE_SIZE = 50;
export const ACCOUNT_FILTERS = [
  ["all", "All"], ["pending", "Waiting"], ["approved", "Approved"], ["declined", "Declined"], ["suspended", "Suspended"],
] as const;
export const ONBOARDING_FILTERS = [["stuck", "Stuck"], ["started", "Not finished"], ["finished", "Finished"], ["all", "All"]] as const;

type Param = string | string[] | undefined;
/** Search text, filter and page from the address bar. Anything odd falls back to the first choice. */
export function listParams<F extends string>(sp: Record<string, Param>, filters: readonly (readonly [F, string])[]) {
  const text = (v: Param) => (typeof v === "string" ? v : "");
  const filter = filters.find(([k]) => k === text(sp.filter))?.[0] ?? filters[0]![0];
  const page = /^[1-9]\d{0,5}$/.test(text(sp.page)) ? Number(sp.page) : 1;
  return { q: text(sp.q).trim().slice(0, 200), filter, page, offset: (page - 1) * PAGE_SIZE };
}

// Numbers and dates ------------------------------------------------------------

export const count = (n: number) => new Intl.NumberFormat("en-CA").format(n);
export const plural = (n: number, one: string, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;

/** Day counts are grouped in this time zone too (tz in the migration). */
const ADMIN_TZ = "America/Vancouver";
const DATE = new Intl.DateTimeFormat("en-CA", { timeZone: ADMIN_TZ, year: "numeric", month: "short", day: "numeric" });
const DATE_TIME = new Intl.DateTimeFormat("en-CA", {
  timeZone: ADMIN_TZ, year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
});
export const showDate = (iso: string) => DATE.format(new Date(iso));
export const showDateTime = (iso: string) => DATE_TIME.format(new Date(iso));
/** "Dec 3" for a YYYY-MM-DD day. */
export const showDay = (day: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", month: "short", day: "numeric" }).format(new Date(`${day}T12:00:00Z`));

// Activity log -------------------------------------------------------------------

export type ActivityRow = {
  id: number;
  actor_email: string | null;
  action: string;
  target_user_id: string | null;
  target_email: string | null;
  details: { from?: string; to?: string; cleared?: boolean };
  created_at: string;
};

/** What happened, as a sentence without the person who did it. */
export function activityText(a: Pick<ActivityRow, "action" | "target_email" | "details">): string {
  const who = a.target_email ?? "an account";
  const mode = (m: string | undefined) => SIGNUP_MODE_LABEL[m as SignupMode] ?? m ?? "unknown";
  switch (a.action) {
    case "approve": return `Approved ${who}`;
    case "decline": return `Declined ${who}`;
    case "suspend": return `Suspended ${who}`;
    case "reactivate": return `Reactivated ${who}`;
    case "note": return a.details.cleared ? `Cleared the note on ${who}` : `Changed the note on ${who}`;
    case "signup_mode": return `Changed sign-ups from ${mode(a.details.from)} to ${mode(a.details.to)}`;
    case "admin_added": return `Made ${who} an admin`;
    case "admin_removed": return `Removed ${who} as an admin`;
    default: return a.action;
  }
}

/** Direct link to the project's Supabase dashboard, worked out from its URL so it isn't in the code. */
export function supabaseDashboardUrl(projectUrl: string | undefined): string {
  const ref = projectUrl?.match(/^https:\/\/([a-z0-9]+)\.supabase\.co\/?$/)?.[1];
  return ref ? `https://supabase.com/dashboard/project/${ref}` : "https://supabase.com/dashboard";
}
