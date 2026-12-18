import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

const stripeApi = {
  paymentLinks: { create: vi.fn(), update: vi.fn(), retrieve: vi.fn() },
  checkout: { sessions: { list: vi.fn() } },
};
vi.mock("stripe", () => ({ default: vi.fn(function () { return stripeApi; }) }));

import type { SupabaseClient } from "@supabase/supabase-js";
import { closePayLinks, ensurePayLink, stripeEnabledFor, syncStripePayments } from "./stripe-pay";

const BIZ = "11111111-1111-4111-8111-111111111111";
const INV = "22222222-2222-4222-8222-222222222222";

type Fail = { code: string; message: string } | null;

/** A tiny stand-in for the Supabase client: rows per table, and a log of writes. */
function fakeDb(tables: Record<string, Record<string, unknown>[]>, opts?: { failPayment?: (row: Record<string, unknown>) => Fail }) {
  const writes: { table: string; op: string; row: unknown }[] = [];
  const from = (table: string) => {
    let rows = [...(tables[table] ?? [])];
    let op: "select" | "insert" | "update" = "select";
    let payload: Record<string, unknown> = {};
    let sortCol: string | null = null;
    let sortDir = 1;
    let fromIdx = 0;
    let toIdx = Number.POSITIVE_INFINITY;
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => { rows = rows.filter((r) => r[k] === v); return q; },
      in: (k: string, v: unknown[]) => { rows = rows.filter((r) => v.includes(r[k])); return q; },
      order: (col: string, o?: { ascending?: boolean }) => { sortCol = col; sortDir = o?.ascending === false ? -1 : 1; return q; },
      limit: (n: number) => { toIdx = fromIdx + n - 1; return q; },
      range: (a: number, b: number) => { fromIdx = a; toIdx = b; return q; },
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      insert: (row: Record<string, unknown>) => {
        op = "insert";
        writes.push({ table, op, row });
        const failed = table === "invoice_payments" ? opts?.failPayment?.(row) : null;
        if (failed) return Promise.resolve({ error: failed });
        const dup = table === "invoice_payments" && (tables[table] ?? []).some((r) => r.external_id === row.external_id);
        if (!dup) (tables[table] ??= []).push({ ...row, active: true });
        return Promise.resolve({ error: dup ? { code: "23505", message: "duplicate" } : null });
      },
      update: (p: Record<string, unknown>) => { op = "update"; payload = p; return q; },
      then: (resolve: (v: unknown) => void) => {
        if (op === "update") { for (const r of rows) Object.assign(r, payload); writes.push({ table, op, row: payload }); }
        let page = rows;
        if (sortCol) {
          const col = sortCol;
          page = [...rows].sort((a, b) => {
            const av = a[col], bv = b[col];
            if (av === bv) return 0;
            if (av == null) return 1;
            if (bv == null) return -1;
            return av > bv ? sortDir : -sortDir;
          });
        }
        const end = Number.isFinite(toIdx) ? toIdx + 1 : undefined;
        resolve({ data: page.slice(fromIdx, end), count: rows.length, error: null });
      },
    };
    return q;
  };
  return { db: { from } as unknown as SupabaseClient, writes, tables };
}

const inv = { id: INV, number: "INV-2026-003", status: "sent", balance: 52500, clientName: "Ivash Dental Inc.", businessName: "PRO PIXEL IT LTD." };
const sent = { id: INV, business_id: BIZ, status: "sent" };

beforeEach(() => {
  vi.stubEnv("STRIPE_SECRET_KEY", "rk_test_x");
  vi.stubEnv("STRIPE_BUSINESS_ID", BIZ);
  for (const f of [stripeApi.paymentLinks.create, stripeApi.paymentLinks.update, stripeApi.paymentLinks.retrieve, stripeApi.checkout.sessions.list]) f.mockReset();
  stripeApi.paymentLinks.update.mockResolvedValue({ active: false });
  stripeApi.paymentLinks.retrieve.mockResolvedValue({ id: "plink_1", active: true });
  stripeApi.checkout.sessions.list.mockResolvedValue({ data: [] });
});
afterEach(() => vi.unstubAllEnvs());

describe("stripeEnabledFor", () => {
  it("only allows the business the Stripe key belongs to", () => {
    expect(stripeEnabledFor(BIZ)).toBe(true);
    expect(stripeEnabledFor("33333333-3333-4333-8333-333333333333")).toBe(false);
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    expect(stripeEnabledFor(BIZ)).toBe(false);
  });
});

describe("ensurePayLink", () => {
  it("makes a CAD link for the exact balance and saves it", async () => {
    stripeApi.paymentLinks.create.mockResolvedValue({ id: "plink_1", url: "https://buy.stripe.com/test_1" });
    const { db, tables } = fakeDb({ invoice_pay_links: [] });
    expect(await ensurePayLink(db, BIZ, inv)).toBe("https://buy.stripe.com/test_1");
    const [params] = stripeApi.paymentLinks.create.mock.calls[0]!;
    expect(params.line_items[0].price_data).toMatchObject({ currency: "cad", unit_amount: 52500 });
    expect(params.restrictions).toEqual({ completed_sessions: { limit: 1 } });
    expect(tables.invoice_pay_links).toHaveLength(1);
  });

  it("reuses a link for the same balance", async () => {
    const { db } = fakeDb({ invoice_pay_links: [{ id: "a", business_id: BIZ, invoice_id: INV, link_id: "plink_1", url: "https://buy.stripe.com/x", amount_cents: 52500, active: true }] });
    expect(await ensurePayLink(db, BIZ, inv)).toBe("https://buy.stripe.com/x");
    expect(stripeApi.paymentLinks.create).not.toHaveBeenCalled();
  });

  it("replaces a link whose amount is out of date", async () => {
    stripeApi.paymentLinks.create.mockResolvedValue({ id: "plink_2", url: "https://buy.stripe.com/new" });
    const old = { id: "a", business_id: BIZ, invoice_id: INV, link_id: "plink_1", url: "https://buy.stripe.com/old", amount_cents: 99900, active: true };
    const { db } = fakeDb({ invoice_pay_links: [old], invoices: [sent] });
    expect(await ensurePayLink(db, BIZ, inv)).toBe("https://buy.stripe.com/new");
    expect(stripeApi.paymentLinks.update).toHaveBeenCalledWith("plink_1", { active: false });
    expect(old.active).toBe(false);
  });

  it("keeps an out-of-date link active when Stripe does not switch it off", async () => {
    stripeApi.paymentLinks.update.mockRejectedValue(new Error("timeout"));
    stripeApi.paymentLinks.create.mockResolvedValue({ id: "plink_2", url: "https://buy.stripe.com/new" });
    const old = { id: "a", business_id: BIZ, invoice_id: INV, link_id: "plink_1", url: "https://buy.stripe.com/old", amount_cents: 99900, active: true };
    const { db } = fakeDb({ invoice_pay_links: [old], invoices: [sent] });
    expect(await ensurePayLink(db, BIZ, inv)).toBe("https://buy.stripe.com/new");
    expect(old.active).toBe(true);
    expect(stripeApi.paymentLinks.retrieve).toHaveBeenCalledWith("plink_1");
  });

  it("marks a link off when Stripe says it is already inactive", async () => {
    stripeApi.paymentLinks.update.mockRejectedValue(Object.assign(new Error("This payment link is already inactive."), { code: "payment_link_inactive" }));
    stripeApi.paymentLinks.create.mockResolvedValue({ id: "plink_2", url: "https://buy.stripe.com/new" });
    const old = { id: "a", business_id: BIZ, invoice_id: INV, link_id: "plink_1", url: "https://buy.stripe.com/old", amount_cents: 99900, active: true };
    const { db } = fakeDb({ invoice_pay_links: [old], invoices: [sent] });
    expect(await ensurePayLink(db, BIZ, inv)).toBe("https://buy.stripe.com/new");
    expect(old.active).toBe(false);
    expect(stripeApi.paymentLinks.retrieve).not.toHaveBeenCalled();
  });

  it("makes nothing for drafts, void or paid invoices, or other businesses", async () => {
    const { db } = fakeDb({ invoice_pay_links: [] });
    expect(await ensurePayLink(db, BIZ, { ...inv, status: "draft" })).toBeNull();
    expect(await ensurePayLink(db, BIZ, { ...inv, status: "void" })).toBeNull();
    expect(await ensurePayLink(db, BIZ, { ...inv, balance: 0 })).toBeNull();
    expect(await ensurePayLink(db, "33333333-3333-4333-8333-333333333333", inv)).toBeNull();
    expect(stripeApi.paymentLinks.create).not.toHaveBeenCalled();
  });
});

describe("syncStripePayments", () => {
  const link = (over: Record<string, unknown> = {}) => ({
    id: "a", business_id: BIZ, invoice_id: INV, link_id: "plink_1", url: "https://buy.stripe.com/x", amount_cents: 52500, active: true, created_at: "2026-06-01T00:00:00Z", ...over,
  });
  const paid = (id: string, created = 1_797_400_000) => ({ id, payment_status: "paid", currency: "cad", amount_total: 52500, created, currency_conversion: null });

  it("records a paid session once and switches the link off", async () => {
    stripeApi.checkout.sessions.list.mockResolvedValue({ data: [paid("cs_1")] });
    const l = link();
    const { db, tables } = fakeDb({ invoice_pay_links: [l], invoice_payments: [], invoices: [sent], businesses: [{ id: BIZ, province: "BC" }] });
    expect(await syncStripePayments(db, BIZ)).toBe(1);
    expect(tables.invoice_payments[0]).toMatchObject({ invoice_id: INV, amount_cents: 52500, external_id: "cs_1", method: "Card (Stripe)" });
    expect(l.active).toBe(false);

    l.active = true;
    expect(await syncStripePayments(db, BIZ)).toBe(0);
    expect(tables.invoice_payments).toHaveLength(1);
    expect(l.active).toBe(false);
  });

  it("leaves the link active when Stripe deactivation fails, then retries it", async () => {
    stripeApi.checkout.sessions.list.mockResolvedValue({ data: [paid("cs_1")] });
    stripeApi.paymentLinks.update.mockRejectedValue(new Error("timeout"));
    const l = link();
    const { db, tables } = fakeDb({ invoice_pay_links: [l], invoice_payments: [], invoices: [sent], businesses: [{ id: BIZ, province: "BC" }] });
    expect(await syncStripePayments(db, BIZ)).toBe(1);
    expect(l.active).toBe(true);

    stripeApi.paymentLinks.update.mockResolvedValue({ active: false });
    expect(await syncStripePayments(db, BIZ)).toBe(0);
    expect(tables.invoice_payments).toHaveLength(1);
    expect(l.active).toBe(false);
  });

  it("leaves the link active when a payment cannot be recorded", async () => {
    stripeApi.checkout.sessions.list.mockResolvedValue({ data: [paid("cs_ok", 1_700_000_000), paid("cs_bad")] });
    const l = link();
    const { db, tables } = fakeDb(
      { invoice_pay_links: [l], invoice_payments: [], invoices: [sent] },
      { failPayment: (row) => (row.external_id === "cs_bad" ? { code: "42501", message: "new row violates row-level security" } : null) },
    );
    expect(await syncStripePayments(db, BIZ)).toBe(1);
    expect(tables.invoice_payments.map((p) => p.external_id)).toEqual(["cs_ok"]);
    expect(l.active).toBe(true);
    expect(stripeApi.paymentLinks.update).not.toHaveBeenCalled();
  });

  it("uses the CAD amount when the client paid in another currency", async () => {
    stripeApi.checkout.sessions.list.mockResolvedValue({
      data: [{ id: "cs_2", payment_status: "paid", currency: "usd", amount_total: 38000, created: 1_797_400_000,
        currency_conversion: { source_currency: "cad", amount_total: 52500, amount_subtotal: 52500, fx_rate: "0.72" } }],
    });
    const { db, tables } = fakeDb({ invoice_pay_links: [link()], invoice_payments: [], invoices: [sent] });
    await syncStripePayments(db, BIZ);
    expect(tables.invoice_payments[0]).toMatchObject({ amount_cents: 52500 });
  });

  it("dates the payment where the business is, not in UTC", async () => {
    // 2026-12-15 05:30 UTC is still Dec 14 in British Columbia and already Dec 15 in Nova Scotia.
    const created = Date.parse("2026-12-15T05:30:00Z") / 1000;
    stripeApi.checkout.sessions.list.mockResolvedValue({ data: [paid("cs_late", created)] });
    const pay = async (province: string) => {
      const { db, tables } = fakeDb({
        invoice_pay_links: [link()], invoice_payments: [], invoices: [sent], businesses: [{ id: BIZ, province }],
      });
      await syncStripePayments(db, BIZ);
      return tables.invoice_payments[0]?.paid_on;
    };
    expect(await pay("BC")).toBe("2026-12-14");
    expect(await pay("NS")).toBe("2026-12-15");
  });

  it("ignores unpaid sessions", async () => {
    stripeApi.checkout.sessions.list.mockResolvedValue({ data: [{ id: "cs_3", payment_status: "unpaid", currency: "cad", amount_total: 52500, created: 1 }] });
    const l = link();
    const { db, tables } = fakeDb({ invoice_pay_links: [l], invoice_payments: [], invoices: [sent] });
    expect(await syncStripePayments(db, BIZ)).toBe(0);
    expect(tables.invoice_payments).toHaveLength(0);
    expect(l.active).toBe(true);
  });

  it("switches off an unpaid link once its invoice is void", async () => {
    const l = link();
    const { db } = fakeDb({ invoice_pay_links: [l], invoices: [{ id: INV, business_id: BIZ, status: "void" }] });
    expect(await syncStripePayments(db, BIZ)).toBe(0);
    expect(stripeApi.paymentLinks.update).toHaveBeenCalledWith("plink_1", { active: false });
    expect(l.active).toBe(false);
  });

  it("does not switch off a void invoice's link when its payment could not be saved", async () => {
    stripeApi.checkout.sessions.list.mockResolvedValue({ data: [paid("cs_void")] });
    const l = link();
    const { db, tables } = fakeDb(
      { invoice_pay_links: [l], invoice_payments: [], invoices: [{ id: INV, business_id: BIZ, status: "void" }] },
      { failPayment: () => ({ code: "42501", message: "only sent invoices take payments" }) },
    );
    expect(await syncStripePayments(db, BIZ)).toBe(0);
    expect(tables.invoice_payments).toHaveLength(0);
    expect(l.active).toBe(true);
    expect(stripeApi.paymentLinks.update).not.toHaveBeenCalled();
  });

  it("checks every active link, not only the newest page", async () => {
    const links = Array.from({ length: 101 }, (_, i) => link({
      id: `l${i}`, link_id: `plink_${i}`, created_at: `2026-01-${String((i % 28) + 1).padStart(2, "0")}T${String(i % 24).padStart(2, "0")}:00:00Z`,
    }));
    const { db } = fakeDb({ invoice_pay_links: links, invoices: [sent] });
    await syncStripePayments(db, BIZ);
    expect(stripeApi.checkout.sessions.list).toHaveBeenCalledTimes(101);
    const asked = stripeApi.checkout.sessions.list.mock.calls.map((c) => c[0].payment_link);
    expect(new Set(asked)).toEqual(new Set(links.map((l) => l.link_id)));
  });
});

describe("closePayLinks", () => {
  const link = () => ({ id: "a", business_id: BIZ, invoice_id: INV, link_id: "plink_1", url: "https://buy.stripe.com/x", amount_cents: 52500, active: true, created_at: "2026-06-01T00:00:00Z" });

  it("switches off an unpaid link so the invoice can be voided", async () => {
    const l = link();
    const { db } = fakeDb({ invoice_pay_links: [l], invoice_payments: [], invoices: [sent], businesses: [{ id: BIZ, province: "BC" }] });
    expect(await closePayLinks(db, BIZ, INV)).toBe(true);
    expect(l.active).toBe(false);
    expect(stripeApi.paymentLinks.update).toHaveBeenCalledWith("plink_1", { active: false });
  });

  it("stays open when Stripe cannot switch the link off", async () => {
    stripeApi.paymentLinks.update.mockRejectedValue(new Error("timeout"));
    const l = link();
    const { db } = fakeDb({ invoice_pay_links: [l], invoice_payments: [], invoices: [sent] });
    expect(await closePayLinks(db, BIZ, INV)).toBe(false);
    expect(l.active).toBe(true);
  });

  it("stays open when a payment on the link could not be saved", async () => {
    stripeApi.checkout.sessions.list.mockResolvedValue({
      data: [{ id: "cs_void", payment_status: "paid", currency: "cad", amount_total: 52500, created: 1_797_400_000, currency_conversion: null }],
    });
    const l = link();
    const { db } = fakeDb(
      { invoice_pay_links: [l], invoice_payments: [], invoices: [sent] },
      { failPayment: () => ({ code: "42501", message: "new row violates row-level security" }) },
    );
    expect(await closePayLinks(db, BIZ, INV)).toBe(false);
    expect(l.active).toBe(true);
    expect(stripeApi.paymentLinks.update).not.toHaveBeenCalled();
  });

  it("does nothing when this business has no Stripe account", async () => {
    vi.stubEnv("STRIPE_BUSINESS_ID", "33333333-3333-4333-8333-333333333333");
    const l = link();
    const { db } = fakeDb({ invoice_pay_links: [l] });
    expect(await closePayLinks(db, BIZ, INV)).toBe(true);
    expect(l.active).toBe(true);
    expect(stripeApi.paymentLinks.update).not.toHaveBeenCalled();
  });
});
