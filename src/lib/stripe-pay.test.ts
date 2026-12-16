import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

const stripeApi = {
  paymentLinks: { create: vi.fn(), update: vi.fn() },
  checkout: { sessions: { list: vi.fn() } },
};
vi.mock("stripe", () => ({ default: vi.fn(function () { return stripeApi; }) }));

import type { SupabaseClient } from "@supabase/supabase-js";
import { ensurePayLink, stripeEnabledFor, syncStripePayments } from "./stripe-pay";

const BIZ = "11111111-1111-4111-8111-111111111111";
const INV = "22222222-2222-4222-8222-222222222222";

/** A tiny stand-in for the Supabase client: rows per table, and a log of writes. */
function fakeDb(tables: Record<string, Record<string, unknown>[]>) {
  const writes: { table: string; op: string; row: unknown }[] = [];
  const from = (table: string) => {
    let rows = [...(tables[table] ?? [])];
    let op: "select" | "insert" | "update" = "select";
    let payload: Record<string, unknown> = {};
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => { rows = rows.filter((r) => r[k] === v); return q; },
      in: (k: string, v: unknown[]) => { rows = rows.filter((r) => v.includes(r[k])); return q; },
      order: () => q,
      limit: () => q,
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      insert: (row: Record<string, unknown>) => {
        op = "insert";
        writes.push({ table, op, row });
        const dup = table === "invoice_payments" && (tables[table] ?? []).some((r) => r.external_id === row.external_id);
        if (!dup) (tables[table] ??= []).push({ ...row, active: true });
        return Promise.resolve({ error: dup ? { code: "23505", message: "duplicate" } : null });
      },
      update: (p: Record<string, unknown>) => { op = "update"; payload = p; return q; },
      then: (resolve: (v: unknown) => void) => {
        if (op === "update") { for (const r of rows) Object.assign(r, payload); writes.push({ table, op, row: payload }); }
        resolve({ data: rows, count: rows.length, error: null });
      },
    };
    return q;
  };
  return { db: { from } as unknown as SupabaseClient, writes, tables };
}

const inv = { id: INV, number: "INV-2026-003", status: "sent", balance: 52500, clientName: "Ivash Dental Inc.", businessName: "PRO PIXEL IT LTD." };

beforeEach(() => {
  vi.stubEnv("STRIPE_SECRET_KEY", "rk_test_x");
  vi.stubEnv("STRIPE_BUSINESS_ID", BIZ);
  for (const f of [stripeApi.paymentLinks.create, stripeApi.paymentLinks.update, stripeApi.checkout.sessions.list]) f.mockReset();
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
    stripeApi.checkout.sessions.list.mockResolvedValue({ data: [] });
    stripeApi.paymentLinks.create.mockResolvedValue({ id: "plink_2", url: "https://buy.stripe.com/new" });
    const old = { id: "a", business_id: BIZ, invoice_id: INV, link_id: "plink_1", url: "https://buy.stripe.com/old", amount_cents: 99900, active: true };
    const { db } = fakeDb({ invoice_pay_links: [old] });
    expect(await ensurePayLink(db, BIZ, inv)).toBe("https://buy.stripe.com/new");
    expect(stripeApi.paymentLinks.update).toHaveBeenCalledWith("plink_1", { active: false });
    expect(old.active).toBe(false);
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
  const link = () => ({ id: "a", business_id: BIZ, invoice_id: INV, link_id: "plink_1", url: "https://buy.stripe.com/x", amount_cents: 52500, active: true });

  it("records a paid session once and switches the link off", async () => {
    stripeApi.checkout.sessions.list.mockResolvedValue({
      data: [{ id: "cs_1", payment_status: "paid", currency: "cad", amount_total: 52500, created: 1_797_400_000, currency_conversion: null }],
    });
    const l = link();
    const { db, tables } = fakeDb({ invoice_pay_links: [l], invoice_payments: [] });
    expect(await syncStripePayments(db, BIZ)).toBe(1);
    expect(tables.invoice_payments[0]).toMatchObject({ invoice_id: INV, amount_cents: 52500, external_id: "cs_1", method: "Card (Stripe)" });
    expect(l.active).toBe(false);

    l.active = true;
    expect(await syncStripePayments(db, BIZ)).toBe(0);
    expect(tables.invoice_payments).toHaveLength(1);
  });

  it("uses the CAD amount when the client paid in another currency", async () => {
    stripeApi.checkout.sessions.list.mockResolvedValue({
      data: [{ id: "cs_2", payment_status: "paid", currency: "usd", amount_total: 38000, created: 1_797_400_000,
        currency_conversion: { source_currency: "cad", amount_total: 52500, amount_subtotal: 52500, fx_rate: "0.72" } }],
    });
    const { db, tables } = fakeDb({ invoice_pay_links: [link()], invoice_payments: [] });
    await syncStripePayments(db, BIZ);
    expect(tables.invoice_payments[0]).toMatchObject({ amount_cents: 52500 });
  });

  it("ignores unpaid sessions", async () => {
    stripeApi.checkout.sessions.list.mockResolvedValue({ data: [{ id: "cs_3", payment_status: "unpaid", currency: "cad", amount_total: 52500, created: 1 }] });
    const { db, tables } = fakeDb({ invoice_pay_links: [link()], invoice_payments: [] });
    expect(await syncStripePayments(db, BIZ)).toBe(0);
    expect(tables.invoice_payments).toHaveLength(0);
  });
});
