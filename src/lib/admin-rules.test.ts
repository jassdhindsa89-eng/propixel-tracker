import { describe, expect, it } from "vitest";
import {
  ACCOUNT_ACTIONS, ACCOUNT_FILTERS, ACCOUNT_STATUSES, AccountActionInput, AccountNoteInput, actionsFor, activityText, adminErrorMessage,
  duration, isAdminPath, listParams, needsConfirmation, onboarding, onboardingSummary, ONBOARDING_FILTERS, SignupModeInput,
  supabaseDashboardUrl, type StepTimes,
} from "./admin-rules";
import { fileSize } from "./format";

const now = new Date("2026-12-25T12:00:00Z");
const none: StepTimes = { email_confirmed_at: null, two_step_at: null, first_business_at: null, details_at: null, first_record_at: null };
const all: StepTimes = {
  email_confirmed_at: "2026-12-01T00:00:00Z", two_step_at: "2026-12-01T00:05:00Z", first_business_at: "2026-12-01T00:10:00Z",
  details_at: "2026-12-02T00:00:00Z", first_record_at: "2026-12-03T00:00:00Z",
};

describe("onboarding steps", () => {
  it("starts at the email step", () => {
    const o = onboarding(none);
    expect(o.done).toBe(0);
    expect(o.next?.key).toBe("email");
  });
  it("goes email, two-step, business, details, first record", () => {
    const seen: (string | undefined)[] = [];
    const times = { ...none };
    for (const column of Object.keys(none) as (keyof StepTimes)[]) {
      seen.push(onboarding(times).next?.key);
      times[column] = all[column];
    }
    expect(seen).toEqual(["email", "two_step", "business", "details", "record"]);
    expect(onboarding(times)).toMatchObject({ done: 5, next: null });
  });
  it("points at the first gap when a later step was done early", () => {
    const o = onboarding({ ...all, details_at: null });
    expect(o.done).toBe(4);
    expect(o.next?.key).toBe("details");
  });
});

describe("onboarding summary", () => {
  const base = { ...all, waiting_since: null, is_stuck: false };
  it("says finished", () => expect(onboardingSummary({ ...base, status: "approved" }, now)).toEqual({ text: "Finished", tone: "done" }));
  it("says how long someone has been stuck", () => {
    const a = { ...none, status: "approved" as const, waiting_since: "2026-12-20T12:00:00Z", is_stuck: true };
    expect(onboardingSummary(a, now)).toEqual({ text: "Stuck for 5 days", tone: "stuck" });
  });
  it("blames the admin, not the person, for an approval wait", () => {
    const a = { ...all, first_business_at: null, status: "pending" as const, waiting_since: "2026-12-25T07:00:00Z", is_stuck: false };
    expect(onboardingSummary(a, now).text).toBe("Waiting for your approval for 5 hours");
  });
  it("shows the status of closed accounts", () => {
    expect(onboardingSummary({ ...base, status: "suspended" }, now).text).toBe("Suspended");
    expect(onboardingSummary({ ...base, status: "declined" }, now).text).toBe("Declined");
  });
});

describe("status rules", () => {
  it("offers the right actions for each status", () => {
    expect(actionsFor("pending", false)).toEqual(["approve", "decline"]);
    expect(actionsFor("approved", false)).toEqual(["suspend"]);
    expect(actionsFor("declined", false)).toEqual(["approve"]);
    expect(actionsFor("suspended", false)).toEqual(["reactivate"]);
  });
  it("offers nothing on your own account", () => {
    for (const s of ACCOUNT_STATUSES) expect(actionsFor(s, true)).toEqual([]);
  });
  it("confirms only the actions that take access away", () => {
    expect(ACCOUNT_ACTIONS.filter(needsConfirmation)).toEqual(["decline", "suspend"]);
  });
  it("rejects bad input", () => {
    const userId = "11111111-1111-4111-8111-111111111111";
    expect(AccountActionInput.safeParse({ userId, action: "approve" }).success).toBe(true);
    expect(AccountActionInput.safeParse({ userId, action: "delete" }).success).toBe(false);
    expect(AccountActionInput.safeParse({ userId: "1", action: "approve" }).success).toBe(false);
    expect(AccountNoteInput.safeParse({ userId, note: "x".repeat(2001) }).success).toBe(false);
    expect(SignupModeInput.safeParse("closed").success).toBe(false);
  });
  it("explains refusals", () => {
    expect(adminErrorMessage("LR001")).toContain("your own account");
    expect(adminErrorMessage("LR002")).toContain("last admin");
    expect(adminErrorMessage("42501")).toBe("That didn't work. Nothing was changed.");
  });
});

describe("list parameters", () => {
  it("reads search, filter and page", () => {
    expect(listParams({ q: " ann ", filter: "pending", page: "3" }, ACCOUNT_FILTERS)).toEqual({ q: "ann", filter: "pending", page: 3, offset: 100 });
  });
  it("falls back on anything odd", () => {
    const first = { q: "", filter: "stuck", page: 1, offset: 0 };
    expect(listParams({}, ONBOARDING_FILTERS)).toEqual(first);
    expect(listParams({ q: ["a", "b"], filter: "nope", page: "-1" }, ONBOARDING_FILTERS)).toEqual(first);
    expect(listParams({ page: "1e9" }, ONBOARDING_FILTERS).page).toBe(1);
  });
});

describe("wording", () => {
  it("shows waiting time in the biggest useful unit", () => {
    expect(duration("2026-12-25T11:59:40Z", now)).toBe("under a minute");
    expect(duration("2026-12-25T11:59:00Z", now)).toBe("1 minute");
    expect(duration("2026-12-24T00:00:00Z", now)).toBe("36 hours");
    expect(duration("2026-12-15T12:00:00Z", now)).toBe("10 days");
    expect(duration("2026-12-26T12:00:00Z", now)).toBe("under a minute");
  });
  it("shows file sizes", () => {
    expect([0, 1, 999, 1500, 999_600, 12_400_000, 3_200_000_000].map(fileSize)).toEqual(["0 bytes", "1 byte", "999 bytes", "1.5 KB", "1 MB", "12 MB", "3.2 GB"]);
  });
  it("describes log entries", () => {
    expect(activityText({ action: "suspend", target_email: "a@example.com", details: {} })).toBe("Suspended a@example.com");
    expect(activityText({ action: "signup_mode", target_email: null, details: { from: "open", to: "approval" } })).toBe("Changed sign-ups from Open to Approval required");
    expect(activityText({ action: "note", target_email: "a@example.com", details: { cleared: true } })).toBe("Cleared the note on a@example.com");
  });
  it("links to the right Supabase project only for a hosted project", () => {
    expect(supabaseDashboardUrl("https://abc123.supabase.co")).toBe("https://supabase.com/dashboard/project/abc123");
    expect(supabaseDashboardUrl("http://127.0.0.1:54321")).toBe("https://supabase.com/dashboard");
    expect(supabaseDashboardUrl(undefined)).toBe("https://supabase.com/dashboard");
  });
});

describe("admin paths", () => {
  it("covers /admin and everything under it, nothing else", () => {
    expect(["/admin", "/admin/accounts/1"].every(isAdminPath)).toBe(true);
    expect(["/administrator", "/app/admin", "/"].some(isAdminPath)).toBe(false);
  });
});
