/**
 * Canadian sales tax arithmetic. Rates come from the tax_rates table
 * (never hard-coded here), so a rate change is a data update.
 * Amounts are in cents (integers) to avoid floating-point drift.
 */
export type TaxRate = { gst: number; hst: number; pst: number; qst: number };
export type TaxLines = { gst: number; hst: number; pst: number; qst: number; total: number };

const cents = (n: number) => Math.round(n);

/** Tax on a pre-tax subtotal. `pstApplies` lets an item be exempt from PST/QST. */
export function taxOn(subtotalCents: number, rate: TaxRate, opts: { pstApplies?: boolean } = {}): TaxLines {
  const pstApplies = opts.pstApplies ?? true;
  const gst = cents(subtotalCents * rate.gst);
  const hst = cents(subtotalCents * rate.hst);
  const pst = pstApplies ? cents(subtotalCents * rate.pst) : 0;
  const qst = pstApplies ? cents(subtotalCents * rate.qst) : 0;
  return { gst, hst, pst, qst, total: subtotalCents + gst + hst + pst + qst };
}

/** Back-calculate subtotal and taxes from a tax-included total. */
export function splitTotal(totalCents: number, rate: TaxRate, opts: { pstApplies?: boolean } = {}) {
  const pstApplies = opts.pstApplies ?? true;
  const combined = rate.gst + rate.hst + (pstApplies ? rate.pst + rate.qst : 0);
  const subtotal = cents(totalCents / (1 + combined));
  const lines = taxOn(subtotal, rate, { pstApplies });
  // Put any rounding cent on the subtotal so the parts always add up to the total.
  const adjust = totalCents - lines.total;
  return { subtotal: subtotal + adjust, ...lines, total: totalCents };
}

/**
 * Sanity checks shown on the confirm screen (ported from the Apps Script
 * trackers). Warnings, not errors: the person can still save.
 */
export function receiptWarnings(r: { subtotal: number; gst: number; pst: number; total: number }, rate: TaxRate): string[] {
  const w: string[] = [];
  const tolerance = (base: number) => 5 + Math.abs(base) * 0.002; // 5 cents + 0.2%
  const federal = rate.hst || rate.gst;
  if (r.subtotal > 0 && r.gst > 0 && Math.abs(r.gst - r.subtotal * federal) > tolerance(r.subtotal)) {
    w.push(`${rate.hst ? "HST" : "GST"} is not ${+(federal * 100).toFixed(3)}% of the subtotal. Check for exempt items or a mis-read.`);
  }
  const prov = rate.pst || rate.qst;
  if (r.subtotal > 0 && r.pst > 0 && prov > 0 && Math.abs(r.pst - r.subtotal * prov) > tolerance(r.subtotal)) {
    w.push(`PST is not ${+(prov * 100).toFixed(3)}% of the subtotal. Some items may be exempt.`);
  }
  if (Math.abs(r.subtotal + r.gst + r.pst - r.total) > 2) {
    w.push("Subtotal + taxes does not equal the total (tips, fees, deposits or a mis-read).");
  }
  return w;
}
