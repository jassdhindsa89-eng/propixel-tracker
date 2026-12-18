/** Ledger mark shared by the favicon, home-screen icon, and social image. */
export function LedgerMark({ box }: { box: number }) {
  const line = Math.max(2, Math.round(box * 0.075));
  const inner = Math.round(box * 0.5);
  const short = Math.round(inner * 0.62);
  return (
    <div
      style={{
        width: box,
        height: box,
        background: "#0369a1",
        borderRadius: Math.round(box * 0.22),
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", width: inner }}>
        <div style={{ height: line, background: "white", borderRadius: line }} />
        <div style={{ height: line, background: "white", borderRadius: line, marginTop: line }} />
        <div style={{ height: line, width: short, background: "white", borderRadius: line, marginTop: line }} />
      </div>
    </div>
  );
}
