"use client";
import { useState } from "react";
import { fileSize } from "@/lib/format";

/**
 * Small single-series charts built from plain elements. One series means
 * one colour (no legend); values are in cents unless `unit` says otherwise.
 * Every value is also in the table on the same page, so the hover readout
 * never hides anything.
 */
const SERIES = "#257de0";
const fmt = (cents: number) => new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 }).format(cents / 100);
const fmtExact = (cents: number) => new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" }).format(cents / 100);

function niceMax(v: number) {
  if (v <= 0) return 100_00;
  const d = v / 100;
  const pow = 10 ** Math.floor(Math.log10(d));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * pow * 4 >= d)! * pow;
  return step * 4 * 100;
}
const tick = (cents: number) => {
  const d = cents / 100;
  return d >= 10000 ? `$${Math.round(d / 1000)}K` : `$${d.toLocaleString("en-CA")}`;
};

/** What the numbers are. Money is in cents; the rest are plain whole numbers. */
export type Unit = "money" | "count" | "bytes";
const whole = (n: number) => new Intl.NumberFormat("en-CA").format(n);
const short = (n: number) => new Intl.NumberFormat("en-CA", { notation: "compact", maximumFractionDigits: 1 }).format(n);
const inUnit: Record<Unit, { exact: (n: number) => string; label: (n: number) => string }> = {
  money: { exact: fmtExact, label: fmt },
  count: { exact: whole, label: short },
  bytes: { exact: fileSize, label: fileSize },
};

/** Top of a whole-number axis with four equal whole steps. */
function countMax(v: number) {
  if (v <= 4) return 4;
  return niceMax(v * 100) / 100;
}

/**
 * One column per day for whole-number counts. Only every seventh day is
 * labelled, counting back from the last, so 30 days fit on a phone.
 */
export function DayColumns({ values, labels, noun }: { values: number[]; labels: string[]; noun: [one: string, many: string] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = countMax(Math.max(0, ...values));
  const ticks = [0, 1, 2, 3, 4].map((i) => (max / 4) * i);
  const say = (v: number) => `${whole(v)} ${v === 1 ? noun[0] : noun[1]}`;
  const last = values.length - 1;
  return (
    <div>
      <div className="flex h-36">
        <div className="relative w-10 shrink-0 text-xs text-slate-500">
          {ticks.map((t) => <span key={t} className="absolute right-2 tabular-nums" style={{ bottom: `${(t / max) * 100}%`, transform: "translateY(50%)" }}>{short(t)}</span>)}
        </div>
        <div className="relative flex-1">
          {ticks.map((t) => <div key={t} className="absolute inset-x-0 border-t border-slate-100" style={{ bottom: `${(t / max) * 100}%` }} />)}
          <div className="absolute inset-0 flex items-end gap-0.5">
            {values.map((v, i) => (
              <div key={labels[i]} tabIndex={0} role="img" aria-label={`${labels[i]}: ${say(v)}`}
                onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
                className="relative flex h-full flex-1 items-end outline-none focus-visible:bg-slate-100/60">
                <div className="w-full rounded-t-sm transition-[height,opacity] duration-500"
                  style={{ height: `${(v / max) * 100}%`, minHeight: v > 0 ? 2 : 0, background: SERIES, opacity: hover === null || hover === i ? 1 : 0.45 }} />
                {hover === i && (
                  <div className={`pointer-events-none absolute z-10 mb-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg ${i > last / 2 ? "right-0" : "left-0"}`}
                    style={{ bottom: `${Math.min(v / max, 0.6) * 100}%` }}>
                    <div className="text-sm font-semibold tabular-nums text-slate-900">{say(v)}</div>
                    <div className="text-slate-500">{labels[i]}</div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="relative ml-10 h-6 border-t border-slate-300 text-xs text-slate-500">
        {labels.map((l, i) => (last - i) % 7 === 0 && (
          <span key={l} className="absolute top-1 whitespace-nowrap" style={{ right: `${((last - i) / values.length) * 100}%` }}>{l}</span>
        ))}
      </div>
    </div>
  );
}

export function MonthColumns({ values, labels, detail }: { values: number[]; labels: string[]; detail?: string[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(...values));
  const ticks = [0, 1, 2, 3, 4].map((i) => (max / 4) * i);
  return (
    <div className="relative">
      <div className="flex h-56">
        <div className="relative w-14 shrink-0 text-right text-xs text-slate-500">
          {ticks.map((t) => (
            <span key={t} className="absolute right-2 -translate-y-1/2 tabular-nums" style={{ bottom: `${(t / max) * 100}%`, transform: "translateY(50%)" }}>{tick(t)}</span>
          ))}
        </div>
        <div className="relative flex-1">
          {ticks.map((t) => (
            <div key={t} className="absolute inset-x-0 border-t border-slate-100" style={{ bottom: `${(t / max) * 100}%` }} />
          ))}
          <div className="absolute inset-0 flex items-end">
            {values.map((v, i) => (
              <div
                key={i}
                tabIndex={0}
                role="img"
                aria-label={`${labels[i]}: ${fmtExact(v)}`}
                onPointerEnter={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                className="relative flex h-full flex-1 items-end justify-center outline-none focus-visible:bg-slate-100/60"
              >
                <div
                  className="w-full max-w-6 rounded-t transition-[height,opacity] duration-500"
                  style={{ height: `${(v / max) * 100}%`, minHeight: v > 0 ? 2 : 0, background: SERIES, opacity: hover === null || hover === i ? 1 : 0.45 }}
                />
                {hover === i && (
                  <div className="pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg" style={{ bottom: `${(v / max) * 100}%` }}>
                    <div className="text-sm font-semibold tabular-nums text-slate-900">{fmtExact(v)}</div>
                    <div className="text-slate-500">{labels[i]}{detail?.[i] ? ` · ${detail[i]}` : ""}</div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="ml-14 flex border-t border-slate-300 pt-1">
        {labels.map((l) => <span key={l} className="flex-1 text-center text-xs text-slate-500">{l.slice(0, 3)}</span>)}
      </div>
    </div>
  );
}

export function RankedBars({ items, limit = 10, unit = "money" }: { items: { label: string; value: number; detail?: string; key?: string }[]; limit?: number; unit?: Unit }) {
  const { exact, label } = inUnit[unit];
  const [hover, setHover] = useState<number | null>(null);
  const top = items.slice(0, limit);
  const rest = items.slice(limit).reduce((s, x) => s + x.value, 0);
  const list: typeof items = rest > 0 ? [...top, { label: `Other (${items.length - limit})`, value: rest }] : top;
  const max = Math.max(1, ...list.map((x) => x.value));
  if (list.length === 0) return <p className="py-6 text-center text-sm text-slate-500">Nothing to show yet.</p>;
  return (
    <ul className="space-y-2.5">
      {list.map((x, i) => (
        <li
          key={x.key ?? x.label}
          tabIndex={0}
          onPointerEnter={() => setHover(i)}
          onPointerLeave={() => setHover(null)}
          onFocus={() => setHover(i)}
          onBlur={() => setHover(null)}
          className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] items-center gap-3 rounded outline-none focus-visible:ring-2 focus-visible:ring-sky-600/30"
          aria-label={`${x.label}: ${exact(x.value)}${x.detail ? `, ${x.detail}` : ""}`}
        >
          <span className="truncate text-sm text-slate-700" title={x.label}>{x.label}</span>
          <span className="flex items-center gap-3">
            <span className="relative h-4 flex-1">
              <span
                className="absolute inset-y-0 left-0 rounded-r transition-[width,opacity] duration-500"
                style={{ width: `${(x.value / max) * 100}%`, minWidth: 2, background: SERIES, opacity: hover === null || hover === i ? 1 : 0.45 }}
              />
            </span>
            <span className="w-16 shrink-0 text-right text-xs tabular-nums text-slate-700">{label(x.value)}</span>
          </span>
          {hover === i && x.detail && <span className="col-start-2 -mt-1.5 text-xs text-slate-500">{x.detail}</span>}
        </li>
      ))}
    </ul>
  );
}

export type Series = { name: string; color: string; values: number[] };

/** Grouped monthly columns for two series (e.g. income and expenses), with a legend. */
export function GroupedColumns({ series, labels }: { series: Series[]; labels: string[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(...series.flatMap((s) => s.values)));
  const ticks = [0, 1, 2, 3, 4].map((i) => (max / 4) * i);
  return (
    <div className="space-y-3">
      <ul className="flex flex-wrap gap-4 text-sm text-slate-700">
        {series.map((s) => (
          <li key={s.name} className="flex items-center gap-2"><span className="size-3 rounded-sm" style={{ background: s.color }} />{s.name}</li>
        ))}
      </ul>
      <div className="flex h-56">
        <div className="relative w-14 shrink-0 text-xs text-slate-500">
          {ticks.map((t) => <span key={t} className="absolute right-2 tabular-nums" style={{ bottom: `${(t / max) * 100}%`, transform: "translateY(50%)" }}>{tick(t)}</span>)}
        </div>
        <div className="relative flex-1">
          {ticks.map((t) => <div key={t} className="absolute inset-x-0 border-t border-slate-100" style={{ bottom: `${(t / max) * 100}%` }} />)}
          <div className="absolute inset-0 flex items-end">
            {labels.map((label, i) => (
              <div key={label} tabIndex={0} role="img"
                aria-label={`${label}: ${series.map((s) => `${s.name} ${fmtExact(s.values[i] ?? 0)}`).join(", ")}`}
                onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
                className="relative flex h-full flex-1 items-end justify-center gap-0.5 outline-none focus-visible:bg-slate-100/60">
                {series.map((s) => (
                  <div key={s.name} className="w-full max-w-3 rounded-t transition-[height,opacity] duration-500"
                    style={{ height: `${((s.values[i] ?? 0) / max) * 100}%`, minHeight: (s.values[i] ?? 0) > 0 ? 2 : 0, background: s.color, opacity: hover === null || hover === i ? 1 : 0.45 }} />
                ))}
                {hover === i && (
                  <div className="pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
                    <div className="mb-1 text-slate-500">{label}</div>
                    {series.map((s) => (
                      <div key={s.name} className="flex items-center gap-2">
                        <span className="h-0.5 w-3 rounded" style={{ background: s.color }} />
                        <span className="font-semibold tabular-nums text-slate-900">{fmtExact(s.values[i] ?? 0)}</span>
                        <span className="text-slate-500">{s.name}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="ml-14 flex border-t border-slate-300 pt-1">
        {labels.map((l) => <span key={l} className="flex-1 text-center text-xs text-slate-500">{l.slice(0, 3)}</span>)}
      </div>
    </div>
  );
}
