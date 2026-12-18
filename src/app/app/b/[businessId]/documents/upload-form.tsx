"use client";
import { useState } from "react";
import { DOCUMENT_FILE_ACCEPT } from "@/lib/documents";
import { uploadStatusLabel } from "@/lib/upload-flow";
import { UploadIcon } from "@/components/icons";
import { CaptureInputs } from "@/components/capture-inputs";
import { useDocumentUpload } from "./use-document-upload";

/** mode "invoice": an invoice this business issued, opened in the invoice editor after reading. */
export function UploadForm({ businessId, mode = "document" }: { businessId: string; mode?: "document" | "invoice" }) {
  const forInvoice = mode === "invoice";
  const upload = useDocumentUpload(businessId, mode);
  const [dragging, setDragging] = useState(false);
  const { busy, step, error } = upload;

  const steps = [["uploading", "Upload"], ["reading", "AI reads it"], ["review", forInvoice ? "You check the invoice" : "You check it"]] as const;
  const at = step === "preparing" || step === "uploading" ? 0 : step === "reading" ? 1 : -1;
  const live = step === "idle" ? "" : uploadStatusLabel(step, upload.index, upload.total);

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <div>
        <h2 className="font-semibold">{forInvoice ? "Import an invoice you sent" : "Add a receipt, bill or invoice"}</h2>
        <p className="text-sm text-slate-600">
          {forInvoice
            ? "Take a photo or choose a PDF up to 10 MB. The AI fills in the client, lines and dates, and you check them before saving. A new client is added for you."
            : "Take a photo or choose a PDF up to 10 MB. The AI reads it and you check the details before saving. Large phone photos are reduced automatically."}
        </p>
      </div>
      <div
        onDragOver={(e) => { e.preventDefault(); if (!busy) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!busy) void upload.uploadFiles(Array.from(e.dataTransfer.files));
        }}
        className={`flex w-full flex-col items-center gap-4 rounded-xl border-2 border-dashed p-6 text-center transition sm:p-8 ${
          busy ? "border-sky-300 bg-sky-50/50" : dragging ? "scale-[1.01] border-sky-600 bg-sky-50" : "border-slate-300"
        }`}
      >
        {busy ? (
          <span className="size-8 animate-spin rounded-full border-[3px] border-sky-200 border-t-sky-700" aria-hidden="true" />
        ) : (
          <span className="grid size-12 place-items-center rounded-full bg-sky-50 text-sky-700"><UploadIcon width={24} height={24} /></span>
        )}
        <span className="font-medium" aria-live="polite">
          {step === "idle" && (dragging ? "Drop it here" : "Drop a file here, or use the buttons below")}
          {step !== "idle" && live}
        </span>
        {!busy && (
          <CaptureInputs
            multiple={!forInvoice}
            fileAccept={DOCUMENT_FILE_ACCEPT}
            onPick={(files) => void upload.uploadFiles(files)}
            fileLabel={forInvoice ? "Upload file" : "Upload files"}
          />
        )}
        {!busy && (
          <span className="text-sm text-slate-500">
            {forInvoice ? "One invoice at a time. PDF, or a JPEG, PNG or WebP photo." : "PDF, or a JPEG, PNG or WebP photo. You can choose more than one file."}
          </span>
        )}
      </div>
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
          <button type="button" onClick={upload.cancel} className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition hover:border-red-400 hover:text-red-700">
            Cancel
          </button>
        </div>
      )}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    </div>
  );
}
