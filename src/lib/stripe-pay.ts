import "server-only";
import Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";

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
  client ??= new Stripe(process.env.STRIPE_SECRET_KEY!, { maxNetworkRetries: 1, timeout: 20_000, appInfo: { name: "Pro Pixel Tracker" } });
  return client;
}

type Open = { id: string; invoice_id: string; link_id: string; url: string; amount_cents: number };
export type PayInvoice = { id: string; number: string; status: string; balance: number; clientName: string; businessName: string };

async function switchOff(supabase: SupabaseClient, businessId: string, links: Open[]) {
  for (const l of links) {
    try {
      await stripe().paymentLinks.update(l.link_id, { active: false });
    } catch (err) {
      console.error("Could not switch off Stripe link", l.link_id, err instanceof Error ? err.message : err);
    }
    await supabase.from("invoice_pay_links").update({ active: false }).eq("id", l.id).eq("business_id", businessId);
  }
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
  if (current) {
    await switchOff(supabase, businessId, open.filter((l) => l !== current));
    return current.url;
  }
  await switchOff(supabase, businessId, open);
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
    console.error("Could not create Stripe payment link", err instanceof Error ? err.message : err);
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
 * switches off links that have been paid. Pass invoice ids to check only
 * those. Returns how many payments were recorded.
 */
export async function syncStripePayments(supabase: SupabaseClient, businessId: string, invoiceIds?: string[]): Promise<number> {
  if (!stripeEnabledFor(businessId)) return 0;
  let q = supabase.from("invoice_pay_links").select("id, invoice_id, link_id, url, amount_cents").eq("business_id", businessId).eq("active", true);
  if (invoiceIds) q = q.in("invoice_id", invoiceIds);
  const { data } = await q.order("created_at", { ascending: false }).limit(25);
  let recorded = 0;
  for (const l of (data ?? []) as Open[]) {
    let sessions: Stripe.Checkout.Session[];
    try {
      sessions = (await stripe().checkout.sessions.list({ payment_link: l.link_id, status: "complete", limit: 10 })).data;
    } catch (err) {
      console.error("Could not check Stripe link", l.link_id, err instanceof Error ? err.message : err);
      continue;
    }
    const paid = sessions.filter((s) => s.payment_status === "paid" && cadCents(s) > 0);
    for (const s of paid) {
      const { error } = await supabase.from("invoice_payments").insert({
        business_id: businessId, invoice_id: l.invoice_id, paid_on: new Date(s.created * 1000).toISOString().slice(0, 10),
        amount_cents: cadCents(s), method: "Card (Stripe)", note: `Stripe ${s.id}`.slice(0, 200), external_id: s.id,
      });
      if (!error) recorded++;
      else if (error.code !== "23505") console.error("Could not record Stripe payment", s.id, error.message);
    }
    if (paid.length) await switchOff(supabase, businessId, [l]);
  }
  return recorded;
}
