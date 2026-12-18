import "server-only";
import { Defs, Document, Font, Image, LinearGradient, Link, Page, Rect, Stop, StyleSheet, Svg, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { PRODUCT_NAME } from "@/lib/brand";
import { money } from "@/lib/format";
import { longDate, type InvoiceDoc } from "@/lib/invoice-doc";
import { DEFAULT_ACCENT, DEFAULT_BRAND, noteLines, paymentBlocks, rateLabel, termsLabel } from "@/lib/invoice-design";

const ink = "#1e293b";
const muted = "#526077";
const rule = "#dfe5ee";
const panel = "#f2f4f8";
const stripe = "#f7f9fc";
// Keep words whole; the default splits them with hyphens.
Font.registerHyphenationCallback((word) => [word]);

const W = 532; // Letter width less margins
const bold = "Helvetica-Bold";

const s = StyleSheet.create({
  page: { paddingTop: 30, paddingBottom: 56, paddingHorizontal: 40, fontSize: 9.5, fontFamily: "Helvetica", color: ink, lineHeight: 1.38 },
  row: { flexDirection: "row", justifyContent: "space-between" },
  muted: { color: muted },
  label: { color: muted, fontFamily: bold, marginBottom: 4 },
  metaRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2.5 },
  th: { flexDirection: "row", paddingVertical: 6, paddingHorizontal: 8, color: "#ffffff", fontFamily: bold },
  tr: { flexDirection: "row", paddingVertical: 5, paddingHorizontal: 8, borderBottomWidth: 0.75, borderColor: rule },
  cDesc: { flex: 1, paddingRight: 8 }, cQty: { width: 62, textAlign: "right" }, cNum: { width: 78, textAlign: "right" },
  tRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4.5, borderBottomWidth: 0.75, borderColor: rule },
});

/** A left-to-right fade from the brand colour to the accent, as a box. */
function Fade({ id, from, to, width, height, radius = 0 }: { id: string; from: string; to: string; width: number; height: number; radius?: number }) {
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ position: "absolute", top: 0, left: 0 }}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={from} />
          <Stop offset="1" stopColor={to} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width={String(width)} height={String(height)} rx={String(radius)} ry={String(radius)} fill={`url(#${id})`} />
    </Svg>
  );
}

const STATUS: Record<string, string> = { draft: "Draft", void: "Void" };

function InvoicePdf({ d }: { d: InvoiceDoc }) {
  const { business: b, client: c, invoice: i } = d;
  const brand = b.brand_color || DEFAULT_BRAND;
  const accent = b.accent_color || DEFAULT_ACCENT;
  const pstLabel = i.qst > 0 ? "QST" : "PST";
  const due = Math.max(i.balance, 0);
  const badge = STATUS[i.status] ?? (due === 0 && i.total > 0 ? "Paid" : "Payment due");
  const contact = [b.email, b.website, b.phone].filter(Boolean).join(" · ");
  const taxIds = [b.gst_number && `GST/HST No. ${b.gst_number}`, b.registration_note].filter(Boolean).join(" · ");
  const pay = paymentBlocks(b.payment_methods);
  const notes = noteLines(b.invoice_notes);
  const gstRate = rateLabel(i.gst, i.subtotal);
  const hstRate = rateLabel(i.hst, i.subtotal);

  return (
    <Document title={`Invoice ${i.number}`} author={b.legal_name || b.name} creator={PRODUCT_NAME}>
      <Page size="LETTER" style={s.page}>
        {/* Letterhead */}
        <View style={s.row}>
          <View style={{ maxWidth: 300 }}>
            {b.logo_data_url ? (
              // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt
              <Image src={b.logo_data_url} style={{ height: 52, maxWidth: 240, objectFit: "contain", objectPositionX: 0, marginBottom: 8 }} />
            ) : null}
            <Text style={{ fontFamily: bold, color: brand, fontSize: b.logo_data_url ? 10.5 : 16, marginBottom: 2 }}>{b.legal_name || b.name}</Text>
            {b.address ? <Text style={s.muted}>{b.address}</Text> : null}
            {contact ? <Text style={s.muted}>{contact}</Text> : null}
            {taxIds ? <Text style={s.muted}>{taxIds}</Text> : null}
            {b.pst_number && i.pst > 0 ? <Text style={s.muted}>PST No. {b.pst_number}</Text> : null}
            {b.qst_number && i.qst > 0 ? <Text style={s.muted}>QST No. {b.qst_number}</Text> : null}
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={{ fontFamily: bold, fontSize: 30, color: brand, lineHeight: 1, letterSpacing: 0.5 }}>INVOICE</Text>
            <Text style={{ marginTop: 10, backgroundColor: accent, color: "#ffffff", fontFamily: bold, fontSize: 8.5, paddingVertical: 3, paddingHorizontal: 9, borderRadius: 3 }}>{badge}</Text>
          </View>
        </View>

        <View style={{ height: 4, marginTop: 12, marginBottom: 14, position: "relative" }}><Fade id="rule" from={brand} to={accent} width={W} height={4} /></View>

        {/* Bill to and invoice facts */}
        <View style={s.row}>
          <View style={{ width: 250 }}>
            <Text style={s.label}>Bill to</Text>
            <Text style={{ fontFamily: bold, color: accent, fontSize: 12.5, marginBottom: 2 }}>{c.name}</Text>
            {c.address ? <Text>{c.address}</Text> : null}
            {c.email ? <Text>{c.email}</Text> : null}
          </View>
          <View style={{ width: 230, backgroundColor: panel, borderRadius: 5, paddingVertical: 6, paddingHorizontal: 12 }}>
            {[
              ["Invoice no.", i.number],
              ["Issue date", longDate(i.issue_date)],
              ["Payment terms", termsLabel(i.issue_date, i.due_date)],
              ["Due date", longDate(i.due_date)],
              ["Amount due", money(due)],
            ].map(([k, v], n) => (
              <View key={k} style={s.metaRow}>
                <Text style={s.muted}>{k}</Text>
                <Text style={n === 0 || n === 4 ? { fontFamily: bold } : {}}>{v}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* Lines */}
        <View style={{ marginTop: 14 }}>
          <View style={[s.th, { backgroundColor: brand }]} fixed>
            <Text style={s.cDesc}>Item / service description</Text><Text style={s.cQty}>Qty / hrs</Text><Text style={s.cNum}>Rate</Text><Text style={s.cNum}>Amount</Text>
          </View>
          {d.lines.map((l, k) => (
            <View key={k} style={[s.tr, k % 2 ? { backgroundColor: stripe } : {}]} wrap={false}>
              <Text style={s.cDesc}>{l.description}{l.pstExempt ? ` (${pstLabel} exempt)` : ""}</Text>
              <Text style={s.cQty}>{String(l.quantity)}</Text>
              <Text style={s.cNum}>{money(l.unit)}</Text>
              <Text style={s.cNum}>{money(l.amount)}</Text>
            </View>
          ))}
        </View>
        {i.notes ? <Text style={{ marginTop: 10 }}>{i.notes}</Text> : null}

        {/* How to pay and totals */}
        <View style={[s.row, { marginTop: 14 }]} wrap={false}>
          <View style={{ width: 290 }}>
            {pay.length || d.payUrl ? (
              <>
                <Text style={{ fontFamily: bold, color: accent, fontSize: 11, marginBottom: 6 }}>How to pay</Text>
                {d.payUrl ? (
                  <View style={{ borderLeftWidth: 2.5, borderColor: accent, paddingLeft: 8, marginBottom: 5 }}>
                    <Text style={{ fontFamily: bold }}>Pay online by card</Text>
                    <Link src={d.payUrl} style={{ color: accent, textDecoration: "none" }}>{d.payUrl}</Link>
                  </View>
                ) : null}
                {pay.map((p, k) => (
                  <View key={k} style={{ borderLeftWidth: 2.5, borderColor: accent, paddingLeft: 8, marginBottom: 5 }}>
                    <Text style={{ fontFamily: bold }}>{p.title}</Text>
                    {p.lines.map((l, n) => <Text key={n}>{l}</Text>)}
                  </View>
                ))}
              </>
            ) : null}
          </View>
          <View style={{ width: 220 }}>
            <View style={s.tRow}><Text>Subtotal</Text><Text>{money(i.subtotal)}</Text></View>
            {i.gst > 0 ? <View style={s.tRow}><Text>GST{gstRate ? ` (${gstRate})` : ""}</Text><Text>{money(i.gst)}</Text></View> : null}
            {i.hst > 0 ? <View style={s.tRow}><Text>HST{hstRate ? ` (${hstRate})` : ""} {i.provinceName}</Text><Text>{money(i.hst)}</Text></View> : null}
            {i.pst > 0 ? <View style={s.tRow}><Text>PST</Text><Text>{money(i.pst)}</Text></View> : null}
            {i.qst > 0 ? <View style={s.tRow}><Text>QST</Text><Text>{money(i.qst)}</Text></View> : null}
            {i.paid > 0 ? (
              <>
                <View style={s.tRow}><Text>Total</Text><Text>{money(i.total)}</Text></View>
                <View style={s.tRow}><Text>Paid</Text><Text>-{money(i.paid)}</Text></View>
              </>
            ) : null}
            <View style={{ marginTop: 10, height: 40, position: "relative" }}>
              <Fade id="total" from={brand} to={accent} width={220} height={40} radius={5} />
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", height: 40, paddingHorizontal: 12, color: "#ffffff" }}>
                <Text style={{ fontFamily: bold }}>{i.paid > 0 ? "Balance due (CAD)" : "Total due (CAD)"}</Text>
                <Text style={{ fontFamily: bold, fontSize: 15 }}>{money(i.paid > 0 ? due : i.total)}</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Closing notes */}
        {b.invoice_footer || notes.length ? (
          <View style={[s.row, { marginTop: 12, paddingTop: 8, borderTopWidth: 1, borderColor: brand }]} wrap={false}>
            <View style={{ width: 250 }}>
              <Text style={{ fontFamily: bold, color: brand, fontSize: 11, marginBottom: 4 }}>Thank you for your business.</Text>
              {b.invoice_footer ? <Text style={s.muted}>{b.invoice_footer}</Text> : null}
            </View>
            <View style={{ width: 250 }}>
              {notes.map((n, k) => (
                <Text key={k} style={{ marginBottom: 4 }}>
                  {n.label ? <Text style={{ fontFamily: bold }}>{n.label} </Text> : null}
                  {n.text}
                </Text>
              ))}
            </View>
          </View>
        ) : null}

        {/* Footer band and page numbers on every page */}
        <View fixed style={{ position: "absolute", bottom: 22, left: 40, right: 40, height: 22, justifyContent: "center", backgroundColor: panel, borderRadius: 3 }}>
          <Text style={{ textAlign: "center", fontSize: 8, color: muted }}>{b.tagline || b.legal_name || b.name}</Text>
        </View>
        <Text fixed style={{ position: "absolute", bottom: 8, left: 40, right: 40, fontSize: 7, color: muted, textAlign: "center" }}
          render={({ pageNumber, totalPages }) => (totalPages > 1 ? `${i.number} · page ${pageNumber} of ${totalPages}` : "")} />
      </Page>
    </Document>
  );
}

export async function invoicePdf(d: InvoiceDoc): Promise<Buffer> {
  return renderToBuffer(<InvoicePdf d={d} />);
}
