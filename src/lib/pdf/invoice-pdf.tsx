import "server-only";
import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { money } from "@/lib/format";
import { longDate, type InvoiceDoc } from "@/lib/invoice-doc";

const ink = "#0f172a";
const muted = "#475569";
const faint = "#94a3b8";
const rule = "#cbd5e1";
const s = StyleSheet.create({
  page: { padding: 48, fontSize: 10, fontFamily: "Helvetica", color: ink, lineHeight: 1.4 },
  row: { flexDirection: "row", justifyContent: "space-between" },
  biz: { fontSize: 15, fontFamily: "Helvetica-Bold", marginBottom: 4 },
  muted: { color: muted },
  title: { fontSize: 24, color: faint, letterSpacing: 2, textAlign: "right", lineHeight: 1, marginBottom: 10 },
  meta: { flexDirection: "row", justifyContent: "flex-end", marginTop: 2 },
  metaLabel: { color: muted, width: 70, textAlign: "right", marginRight: 8 },
  label: { fontSize: 8, color: muted, textTransform: "uppercase", letterSpacing: 1, marginBottom: 2 },
  th: { flexDirection: "row", borderBottomWidth: 1, borderColor: rule, paddingBottom: 4, color: muted },
  tr: { flexDirection: "row", borderBottomWidth: 0.5, borderColor: "#e2e8f0", paddingVertical: 5 },
  cDesc: { flex: 1, paddingRight: 8 }, cQty: { width: 50, textAlign: "right" }, cNum: { width: 80, textAlign: "right" },
  totals: { marginLeft: "auto", width: 220, marginTop: 12 },
  tRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2 },
  tTotal: { flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, borderColor: rule, paddingTop: 4, marginTop: 2, fontFamily: "Helvetica-Bold" },
  foot: { marginTop: 24, borderTopWidth: 0.5, borderColor: rule, paddingTop: 10, color: muted },
});

function InvoicePdf({ d }: { d: InvoiceDoc }) {
  const { business: b, client: c, invoice: i } = d;
  const pstLabel = i.qst > 0 ? "QST" : "PST";
  return (
    <Document title={`Invoice ${i.number}`} author={b.name} creator="Pro Pixel Tracker">
      <Page size="LETTER" style={s.page}>
        <View style={s.row}>
          <View style={{ maxWidth: 280 }}>
            <Text style={s.biz}>{b.name}</Text>
            {b.address ? <Text style={s.muted}>{b.address}</Text> : null}
            {b.email || b.phone ? <Text style={s.muted}>{[b.email, b.phone].filter(Boolean).join(" · ")}</Text> : null}
            {b.gst_number ? <Text style={s.muted}>GST/HST no. {b.gst_number}</Text> : null}
            {b.pst_number && i.pst > 0 ? <Text style={s.muted}>PST no. {b.pst_number}</Text> : null}
            {b.qst_number && i.qst > 0 ? <Text style={s.muted}>QST no. {b.qst_number}</Text> : null}
          </View>
          <View>
            <Text style={s.title}>INVOICE</Text>
            <View style={s.meta}><Text style={s.metaLabel}>Number</Text><Text style={{ fontFamily: "Helvetica-Bold" }}>{i.number}</Text></View>
            <View style={s.meta}><Text style={s.metaLabel}>Date</Text><Text>{longDate(i.issue_date)}</Text></View>
            <View style={s.meta}><Text style={s.metaLabel}>Due</Text><Text>{longDate(i.due_date)}</Text></View>
            <View style={s.meta}><Text style={s.metaLabel}>Amount due</Text><Text style={{ fontFamily: "Helvetica-Bold" }}>{money(Math.max(i.balance, 0))}</Text></View>
          </View>
        </View>

        <View style={{ marginTop: 24 }}>
          <Text style={s.label}>Bill to</Text>
          <Text style={{ fontFamily: "Helvetica-Bold" }}>{c.name}</Text>
          {c.address ? <Text style={s.muted}>{c.address}</Text> : null}
          {c.email ? <Text style={s.muted}>{c.email}</Text> : null}
        </View>

        <View style={{ marginTop: 24 }}>
          <View style={s.th} fixed>
            <Text style={s.cDesc}>Description</Text><Text style={s.cQty}>Qty</Text><Text style={s.cNum}>Price</Text><Text style={s.cNum}>Amount</Text>
          </View>
          {d.lines.map((l, k) => (
            <View key={k} style={s.tr} wrap={false}>
              <Text style={s.cDesc}>{l.description}{l.pstExempt ? ` (${pstLabel} exempt)` : ""}</Text>
              <Text style={s.cQty}>{String(l.quantity)}</Text>
              <Text style={s.cNum}>{money(l.unit)}</Text>
              <Text style={s.cNum}>{money(l.amount)}</Text>
            </View>
          ))}
        </View>

        <View style={s.totals} wrap={false}>
          <View style={s.tRow}><Text style={s.muted}>Subtotal</Text><Text>{money(i.subtotal)}</Text></View>
          {i.gst > 0 ? <View style={s.tRow}><Text style={s.muted}>GST</Text><Text>{money(i.gst)}</Text></View> : null}
          {i.hst > 0 ? <View style={s.tRow}><Text style={s.muted}>HST ({i.provinceName})</Text><Text>{money(i.hst)}</Text></View> : null}
          {i.pst > 0 ? <View style={s.tRow}><Text style={s.muted}>PST</Text><Text>{money(i.pst)}</Text></View> : null}
          {i.qst > 0 ? <View style={s.tRow}><Text style={s.muted}>QST</Text><Text>{money(i.qst)}</Text></View> : null}
          <View style={s.tTotal}><Text>Total (CAD)</Text><Text>{money(i.total)}</Text></View>
          {i.paid > 0 ? (
            <>
              <View style={s.tRow}><Text style={s.muted}>Paid</Text><Text>-{money(i.paid)}</Text></View>
              <View style={s.tTotal}><Text>Balance due</Text><Text>{money(Math.max(i.balance, 0))}</Text></View>
            </>
          ) : null}
        </View>

        {i.notes || b.invoice_footer ? (
          <View style={s.foot} wrap={false}>
            {i.notes ? <Text style={{ marginBottom: 6 }}>{i.notes}</Text> : null}
            {b.invoice_footer ? <Text>{b.invoice_footer}</Text> : null}
          </View>
        ) : null}
        <Text style={{ position: "absolute", bottom: 24, left: 48, right: 48, fontSize: 8, color: faint, textAlign: "center" }} fixed
          render={({ pageNumber, totalPages }) => (totalPages > 1 ? `${i.number} · page ${pageNumber} of ${totalPages}` : "")} />
      </Page>
    </Document>
  );
}

export async function invoicePdf(d: InvoiceDoc): Promise<Buffer> {
  return renderToBuffer(<InvoicePdf d={d} />);
}
