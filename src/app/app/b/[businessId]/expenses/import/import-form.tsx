"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Papa from "papaparse";
import { mapCategory, mapHeaders, normalizeDate } from "@/lib/expenses";
import { UploadIcon } from "@/components/icons";
import { importExpenses, type ImportResult } from "../actions";

type Row = Record<string, string>;
const COLS = [
  ["expense_date", "Date"], ["vendor", "Vendor"], ["category", "Category"], ["description", "Description"],
  ["subtotal_cents", "Subtotal"], ["gst_cents", "GST"], ["hst_cents", "HST"], ["pst_cents", "PST"], ["total_cents", "Total"],
] as const;
const clean = (s: string | undefined) => (s ?? "").trim();

export function ImportForm({ businessId, categories }: { businessId: string; categories: string[] }) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);

  function load(file: File) {
    setResult(null);
    setNote(null);
    if (file.size > 2 * 1024 * 1024) return setNote("That file is over 2 MB. Split it into smaller files.");
    Papa.parse<Row>(file, {
      header: true,
      skipEmptyLines: "greedy",
      complete: ({ data, meta }) => {
        const map = mapHeaders(meta.fields ?? []);
        const missing = (["expense_date", "vendor", "total_cents"] as const).filter((k) => !map[k]);
        if (missing.length) {
          return setNote(`Couldn't find these columns: ${missing.map((k) => COLS.find(([c]) => c === k)?.[1]).join(", ")}. Found: ${(meta.fields ?? []).join(", ")}.`);
        }
        const out = data
          .map((r) => {
            const get = (k: keyof typeof map) => (map[k] ? clean(r[map[k]!]) : "");
            return {
              expense_date: normalizeDate(get("expense_date")),
              vendor: get("vendor"),
              category: mapCategory(get("category")),
              original_category: get("category"),
              description: get("description").slice(0, 200),
              subtotal_cents: get("subtotal_cents"),
              gst_cents: get("gst_cents"),
              hst_cents: get("hst_cents"),
              pst_cents: get("pst_cents"),
              qst_cents: get("qst_cents"),
              tip_cents: get("tip_cents"),
              total_cents: get("total_cents"),
              payment_method: get("payment_method").slice(0, 60),
              notes: get("notes").slice(0, 500),
            };
          })
          // Drop summary lines like "TOTAL" with no date.
          .filter((r) => r.vendor && /^\d{4}-\d{2}-\d{2}$/.test(r.expense_date));
        setRows(out);
        if (out.length < data.length) setNote(`${data.length - out.length} rows without a date or vendor were left out (for example totals rows).`);
      },
      error: () => setNote("Couldn't read that file. Is it a CSV?"),
    });
  }

  async function save() {
    if (!rows) return;
    setBusy(true);
    const res = await importExpenses(businessId, rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== "original_category"))));
    setBusy(false);
    setResult(res);
    if (res.ok) router.refresh();
  }

  return (
    <div className="space-y-4">
      <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-white p-8 text-center transition hover:border-sky-600 hover:bg-slate-50">
        <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) load(f); }} />
        <span className="grid size-12 place-items-center rounded-full bg-sky-50 text-sky-700"><UploadIcon width={24} height={24} /></span>
        <span className="font-medium">Choose a CSV file</span>
        <span className="text-sm text-slate-500">Columns like Date, Vendor, Category, Description, Subtotal, GST, PST, Total</span>
      </label>
      {note && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{note}</p>}

      {rows && !result?.ok && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-slate-700"><b>{rows.length}</b> rows ready. Check the categories, then import.</p>
            <button onClick={save} disabled={busy || rows.length === 0} className="rounded-lg bg-sky-700 px-4 py-2.5 font-semibold text-white transition hover:bg-sky-800 disabled:opacity-50">
              {busy ? "Importing…" : `Import ${rows.length} rows`}
            </button>
          </div>
          {result && !result.ok && (
            <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
              <p>{result.error}</p>
              <ul className="mt-1 list-disc pl-5">{result.rowErrors?.map((e) => <li key={e.row}>Row {e.row}: {e.message}</li>)}</ul>
            </div>
          )}
          <div className="max-h-[60vh] overflow-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="sticky top-0 bg-slate-50 text-left text-slate-600">
                <tr><th className="px-3 py-2 font-medium">#</th>{COLS.map(([k, l]) => <th key={k} className="px-3 py-2 font-medium">{l}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r, i) => (
                  <tr key={i}>
                    <td className="px-3 py-1.5 text-slate-400">{i + 1}</td>
                    {COLS.map(([k]) =>
                      k === "category" ? (
                        <td key={k} className="px-3 py-1.5">
                          <select value={r.category} aria-label={`Category for row ${i + 1}`}
                            onChange={(e) => setRows((rs) => rs!.map((x, j) => (j === i ? { ...x, category: e.target.value } : x)))}
                            className="rounded border border-slate-300 px-2 py-1">
                            {categories.map((c) => <option key={c}>{c}</option>)}
                          </select>
                          {r.original_category && r.original_category !== r.category && <div className="text-xs text-slate-400">was: {r.original_category}</div>}
                        </td>
                      ) : (
                        <td key={k} className={`px-3 py-1.5 ${k.endsWith("_cents") ? "text-right tabular-nums" : ""}`}>{r[k]}</td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {result?.ok && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
          Imported <b>{result.added}</b> expenses{result.skipped ? `, skipped ${result.skipped} already in the ledger` : ""}.{" "}
          <a href={`/app/b/${businessId}/expenses`} className="font-medium underline">See the ledger</a>
        </div>
      )}
    </div>
  );
}
