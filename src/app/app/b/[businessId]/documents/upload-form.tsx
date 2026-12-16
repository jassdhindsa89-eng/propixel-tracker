"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { DOCUMENT_TYPES, type DocumentMime } from "@/lib/documents";
import { UploadIcon } from "@/components/icons";
import { cancelUpload, readUploadedDocument, startUpload } from "./actions";

const ACCEPT = Object.keys(DOCUMENT_TYPES).join(",");
const MAX_SIDE = 2400;

/**
 * Phone photos are often larger than the AI accepts. Shrink big images in
 * the browser to a JPEG of at most 2400 px on the long side.
 */
async function shrinkIfNeeded(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= 4 * 1024 * 1024) return file;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
  if (!blob) return file;
  return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
}

/** mode "invoice": an invoice this business issued, opened in the invoice editor after reading. */
export function UploadForm({ businessId, mode = "document" }: { businessId: string; mode?: "document" | "invoice" }) {
  const forInvoice = mode === "invoice";
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<"idle" | "uploading" | "reading">("idle");
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  // Each upload gets a number; cancelling bumps it so a late answer is ignored.
  const run = useRef(0);
  const current = useRef<string | null>(null);

  function reset() {
    setStep("idle");
    if (input.current) input.current.value = "";
  }
  function cancel() {
    run.current++;
    const id = current.current;
    current.current = null;
    reset();
    setError(null);
    if (id) void cancelUpload(id);
  }

  async function handle(original: File) {
    setError(null);
    if (!(original.type in DOCUMENT_TYPES)) {
      setError("Upload a PDF or a photo (JPEG, PNG or WebP). iPhone HEIC photos: set the camera to \"Most Compatible\" or share as JPEG.");
      return;
    }
    setStep("uploading");
    const mine = ++run.current;
    const stale = () => mine !== run.current;
    try {
      const file = await shrinkIfNeeded(original);
      const start = await startUpload({ businessId, fileName: file.name, mimeType: file.type as DocumentMime, sizeBytes: file.size });
      if (!start.ok) throw new Error(start.error);
      if (stale()) { void cancelUpload(start.documentId); return; }
      current.current = start.documentId;

      const supabase = createClient();
      const { error: upErr } = await supabase.storage
        .from("documents")
        .upload(start.path, file, { contentType: file.type, upsert: false });
      if (stale()) return;
      if (upErr) throw new Error("The upload failed. Check your connection and try again.");

      setStep("reading");
      const read = await Promise.race([
        readUploadedDocument(start.documentId, forInvoice ? "sales_invoice" : undefined),
        new Promise<{ ok: false; error: string }>((r) =>
          setTimeout(() => r({ ok: false, error: "Reading took too long. Open it from Documents to enter the details yourself, or try again." }), 120_000),
        ),
      ]);
      if (stale()) return;
      current.current = null;
      if (!read.ok) throw new Error(read.error);
      router.push(forInvoice ? `/app/b/${businessId}/invoices/new?from=${start.documentId}` : `/app/b/${businessId}/documents/${start.documentId}`);
    } catch (e) {
      if (stale()) return;
      current.current = null;
      setError(e instanceof Error ? e.message : "Something went wrong.");
      reset();
    }
  }

  const busy = step !== "idle";
  const steps = [["uploading", "Upload"], ["reading", "AI reads it"], ["review", forInvoice ? "You check the invoice" : "You check it"]] as const;
  const at = step === "uploading" ? 0 : step === "reading" ? 1 : -1;
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <div>
        <h2 className="font-semibold">{forInvoice ? "Import an invoice you sent" : "Add a receipt, bill or invoice"}</h2>
        <p className="text-sm text-slate-600">
          {forInvoice
            ? "PDF up to 10 MB, or a photo. The AI fills in the client, lines and dates, and you check them before saving. A new client is added for you."
            : "PDF up to 10 MB, or a photo. The AI reads it and you check the details before saving."}
        </p>
      </div>
      <label
        onDragOver={(e) => { e.preventDefault(); if (!busy) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const f = e.dataTransfer.files?.[0];
          if (f && !busy) void handle(f);
        }}
        className={`flex w-full cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed p-8 text-center transition ${
          busy ? "cursor-wait border-sky-300 bg-sky-50/50" : dragging ? "scale-[1.01] border-sky-600 bg-sky-50" : "border-slate-300 hover:border-sky-600 hover:bg-slate-50"
        }`}
      >
        <input
          ref={input}
          type="file"
          accept={ACCEPT}
          disabled={busy}
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handle(f);
          }}
        />
        {busy ? (
          <span className="size-8 animate-spin rounded-full border-[3px] border-sky-200 border-t-sky-700" aria-hidden="true" />
        ) : (
          <span className="grid size-12 place-items-center rounded-full bg-sky-50 text-sky-700"><UploadIcon width={24} height={24} /></span>
        )}
        <span className="font-medium" aria-live="polite">
          {step === "idle" && (dragging ? "Drop it here" : "Drop a file here, or tap to choose one")}
          {step === "uploading" && "Uploading…"}
          {step === "reading" && "Reading the document… this takes a few seconds"}
        </span>
        {!busy && <span className="text-sm text-slate-500">On a phone you can take a photo</span>}
      </label>
      {busy && (
        <ol className="flex items-center gap-2 text-xs" aria-label="Progress">
          {steps.map(([key, label], i) => (
            <li key={key} className="flex flex-1 items-center gap-2">
              <span className={`h-1.5 flex-1 rounded-full transition-colors duration-500 ${i < at ? "bg-sky-700" : i === at ? "animate-pulse bg-sky-400" : "bg-slate-200"}`} />
              <span className={i <= at ? "text-slate-700" : "text-slate-400"}>{label}</span>
            </li>
          ))}
        </ol>
      )}
      {busy && (
        <div className="flex justify-end">
          <button type="button" onClick={cancel} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:border-red-400 hover:text-red-700">
            Cancel
          </button>
        </div>
      )}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    </div>
  );
}
