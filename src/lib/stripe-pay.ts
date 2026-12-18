import "server-only";
import Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PRODUCT_NAME, PRODUCT_URL } from "./brand";
import { todayIn } from "./business";

/**
 * Card payments through Stripe payment links.
 *
 * STRIPE_SECRET_KEY is one Stripe account's key (a restricted key is best),
 * so it may only ever take payments for the one business it belongs to:
 * STRIPE_BUSINESS_ID names that business. Other businesses will connect
 * their own Stripe accounts later (Stripe Connect).
 */
export function stripeEnabledFor(businessId: string): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_BUSINESS_ID && process.env.STRIPE_BUSINESS_ID.trim() === businessId);
}

let client: Stripe | null = null;
function stripe(): Stripe {
  client ??= new Stripe(process.env.STRIPE_SECRET_KEY!, { maxNetworkRetries: 1, timeout: 20_000, appInfo: { name: PRODUCT_NAME, url: PRODUCT_URL } });
  return client;
}

type Open = { id: string; invoice_id: string; link_id: string; url: string; amount_cents: number };
export type PayInvoice = { id: string; number: string; status: string; balance: number; clientName: string; businessName: string };

/** Supabase returns at most a thousand rows. Page so an older open link is still checked. */
const PAGE = 100;

function errText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Stripe's own words that the link can no longer take a payment. */
function stripeReportsInactive(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const message = "message" in err && typeof err.message === "string" ? err.message : "";
  return /already inactive/i.test(message);
}

/** True only when Stripe has the link switched off (or reports it already was). */
async function confirmedOff(linkId: string): Promise<boolean> {
  try {
    const updated = await stripe().paymentLinks.update(linkId, { active: false });
    if (updated.active === false) return true;
  } catch (err) {
    if (stripeReportsInactive(err)) return true;
    if ((await linkActive(linkId)) === false) return true;
    console.error("Could not switch off Stripe link", linkId, errText(err));
    return false;
  }
  if ((await linkActive(linkId)) === false) return true;
  console.error("Could not switch off Stripe link", linkId, "Stripe left it active");
  return false;
}

async function linkActive(linkId: string): Promise<boolean | null> {
  try {
    return (await stripe().paymentLinks.retrieve(linkId)).active;
  } catch (err) {
    if (stripeReportsInactive(err)) return false;
    return null;
  }
}

/** Paid checkout sessions for a link, or null when Stripe could not be asked. */
async function paidSessions(linkId: string): Promise<Stripe.Checkout.Session[] | null> {
  try {
    const list = await stripe().checkout.sessions.list({ payment_link: linkId, status: "complete", limit: 10 });
    return list.data.filter((s) => s.payment_status === "paid" && cadCents(s) > 0);
  } catch (err) {
    console.error("Could not check Stripe link", linkId, errText(err));
    return null;
  }
}

/**
 * Records each paid session once. allSaved is false when a write failed for
 * any reason other than the payment already being there.
 */
async function recordPaid(
  supabase: SupabaseClient, businessId: string, l: Open, province: string, paid: Stripe.Checkout.Session[],
): Promise<{ recorded: number; allSaved: boolean }> {
  let recorded = 0;
  let allSaved = true;
  for (const s of paid) {
    const { error } = await supabase.from("invoice_payments").insert({
      business_id: businessId, invoice_id: l.invoice_id,
      paid_on: todayIn(province, new Date(s.created * 1000)),
      amount_cents: cadCents(s), method: "Card (Stripe)", note: `Stripe ${s.id}`.slice(0, 200), external_id: s.id,
    });
    if (!error) recorded++;
    else if (error.code !== "23505") {
      allSaved = false;
      console.error("Could not record Stripe payment", s.id, error.message);
    }
  }
  return { recorded, allSaved };
}

/**
 * Switches links off on Stripe, then in the database. A row stays active
 * when Stripe did not confirm, or a paid session is still unrecorded, so
 * the next sync tries again instead of forgetting a live link.
 */
async function switchOff(supabase: SupabaseClient, businessId: string, links: Open[], province: string) {
  for (const l of links) {
    if (!(await confirmedOff(l.link_id))) continue;
    const paid = await paidSessions(l.link_id);
    if (!paid || !(await recordPaid(supabase, businessId, l, province, paid)).allSaved) continue;
    const { error } = await supabase.from("invoice_pay_links").update({ active: false }).eq("id", l.id).eq("business_id", businessId);
    if (error) console.error("Could not record that the Stripe link is off", l.link_id, error.message);
  }
}

/** Active pay links, oldest first. Null when the list itself could not be read. */
async function listActive(supabase: SupabaseClient, businessId: string, invoiceIds?: string[]): Promise<Open[] | null> {
  const all: Open[] = [];
  const seen = new Set<string>();
  for (let start = 0; ; start += PAGE) {
    let q = supabase.from("invoice_pay_links").select("id, invoice_id, link_id, url, amount_cents").eq("business_id", businessId).eq("active", true);
    if (invoiceIds) q = q.in("invoice_id", invoiceIds);
    const { data, error } = await q.order("created_at", { ascending: true }).range(start, start + PAGE - 1);
    if (error) {
      console.error("Could not list pay links", error.message);
      return null;
    }
    const batch = (data ?? []) as Open[];
    const fresh = batch.filter((l) => !seen.has(l.id));
    if (fresh.length === 0) return all;
    for (const l of fresh) seen.add(l.id);
    all.push(...fresh);
    if (batch.length < PAGE) return all;
  }
}

async function businessProvince(supabase: SupabaseClient, businessId: string): Promise<string> {
  const { data } = await supabase.from("businesses").select("province").eq("id", businessId).maybeSingle();
  const province = data?.province;
  return typeof province === "string" && province ? province : "BC";
}

async function voidedInvoiceIds(supabase: SupabaseClient, businessId: string, invoiceIds: string[]): Promise<Set<string>> {
  const ids = [...new Set(invoiceIds)];
  const voided = new Set<string>();
  for (let i = 0; i < ids.length; i += PAGE) {
    const { data, error } = await supabase.from("invoices").select("id, status").eq("business_id", businessId).in("id", ids.slice(i, i + PAGE));
    if (error) {
      console.error("Could not read invoice status", error.message);
      continue;
    }
    for (const row of data ?? []) if (row.status === "void") voided.add(row.id);
  }
  return voided;
}

/**
 * The invoice's pay link for its current balance, made if needed. Returns
 * null when Stripe isn't set up for this business, the invoice is void or
 * a draft (unless it is about to be sent), or nothing is owed.
 */
export async function ensurePayLink(supabase: SupabaseClient, businessId: string, inv: PayInvoice, opts: { sending?: boolean } = {}): Promise<string | null> {
  if (!stripeEnabledFor(businessId)) return null;
  if (!(inv.status === "sent" || (opts.sending && inv.status === "draft")) || inv.balance <= 0) return null;
  const { data } = await supabase
    .from("invoice_pay_links").select("id, invoice_id, link_id, url, amount_cents")
    .eq("business_id", businessId).eq("invoice_id", inv.id).eq("active", true);
  const open = (data ?? []) as Open[];
  // Before replacing an old link, record anything already paid through it.
  if (open.some((l) => l.amount_cents !== inv.balance) && (await syncStripePayments(supabase, businessId, [inv.id])) > 0) return null;
  const current = open.find((l) => l.amount_cents === inv.balance);
  const stale = current ? open.filter((l) => l !== current) : open;
  if (stale.length) await switchOff(supabase, businessId, stale, await businessProvince(supabase, businessId));
  if (current) return current.url;
  const { count: made } = await supabase.from("invoice_pay_links").select("id", { count: "exact", head: true }).eq("business_id", businessId).eq("invoice_id", inv.id);
  try {
    const link = await stripe().paymentLinks.create(
      {
        line_items: [{
          quantity: 1,
          price_data: {
            currency: "cad",
            unit_amount: inv.balance,
            product_data: { name: `Invoice ${inv.number}`, description: `${inv.businessName} invoice for ${inv.clientName}`.slice(0, 500) },
          },
        }],
        metadata: { invoice_id: inv.id, business_id: businessId, invoice_number: inv.number },
        payment_intent_data: { description: `Invoice ${inv.number}`, metadata: { invoice_id: inv.id, invoice_number: inv.number } },
        // One payment per link: a new link is made if the balance changes.
        restrictions: { completed_sessions: { limit: 1 } },
        inactive_message: `This payment link is no longer active. Please contact ${inv.businessName} for the latest invoice.`.slice(0, 500),
        after_completion: { type: "hosted_confirmation", hosted_confirmation: { custom_message: `Thank you. ${inv.businessName} has received your payment for invoice ${inv.number}.`.slice(0, 500) } },
      },
      // Two requests racing for the same new link get the same link back.
      { idempotencyKey: `pay-link-${inv.id}-${made ?? 0}-${inv.balance}` },
    );
    const { error } = await supabase.from("invoice_pay_links").insert({
      business_id: businessId, invoice_id: inv.id, link_id: link.id, url: link.url, amount_cents: inv.balance,
    });
    if (error) {
      // Likely a race that already saved this link: use whatever is saved.
      const { data: again } = await supabase.from("invoice_pay_links").select("url").eq("business_id", businessId).eq("link_id", link.id).maybeSingle();
      return again?.url ?? null;
    }
    return link.url;
  } catch (err) {
    console.error("Could not create Stripe payment link", errText(err));
    return null;
  }
}

/** What a checkout session paid, in Canadian cents, even when the client paid in another currency. */
function cadCents(s: Stripe.Checkout.Session): number {
  if (s.currency === "cad") return s.amount_total ?? 0;
  if (s.currency_conversion?.source_currency === "cad") return s.currency_conversion.amount_total;
  return 0;
}

/**
 * Records card payments made through open pay links, at most once each, and
 * switches off links that have been paid. A link on a void invoice is
 * switched off too, once nothing paid is waiting to be recorded. Pass
 * invoice ids to check only those. Returns how many payments were recorded.
 */
export async function syncStripePayments(supabase: SupabaseClient, businessId: string, invoiceIds?: string[]): Promise<number> {
  if (!stripeEnabledFor(businessId)) return 0;
  const links = await listActive(supabase, businessId, invoiceIds);
  if (!links?.length) return 0;
  const province = await businessProvince(supabase, businessId);
  const voided = await voidedInvoiceIds(supabase, businessId, links.map((l) => l.invoice_id));
  let recorded = 0;
  for (const l of links) {
    const paid = await paidSessions(l.link_id);
    if (!paid) continue;
    const saved = await recordPaid(supabase, businessId, l, province, paid);
    recorded += saved.recorded;
    // Leave the link active when a payment did not save, so it is tried again.
    if (saved.allSaved && (paid.length > 0 || voided.has(l.invoice_id))) await switchOff(supabase, businessId, [l], province);
  }
  return recorded;
}

/**
 * Records anything already paid, then switches off every active pay link
 * for one invoice. Returns false when a link is still active: Stripe did
 * not confirm, or a payment could not be saved. The invoice should stay
 * sent in that case, so the payment can still be recorded and the link
 * retried. Returns true when Stripe is not used for this business.
 */
export async function closePayLinks(supabase: SupabaseClient, businessId: string, invoiceId: string): Promise<boolean> {
  if (!stripeEnabledFor(businessId)) return true;
  const province = await businessProvince(supabase, businessId);
  await syncStripePayments(supabase, businessId, [invoiceId]);
  const open = await listActive(supabase, businessId, [invoiceId]);
  if (!open) return false;
  for (const l of open) {
    const paid = await paidSessions(l.link_id);
    if (!paid || paid.length > 0) continue;
    await switchOff(supabase, businessId, [l], province);
  }
  // A payment that finished while the links were being switched off.
  await syncStripePayments(supabase, businessId, [invoiceId]);
  const left = await listActive(supabase, businessId, [invoiceId]);
  return left !== null && left.length === 0;
}
