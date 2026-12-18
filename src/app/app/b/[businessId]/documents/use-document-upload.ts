"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { uploadFileError, type DocumentMime } from "@/lib/documents";
import { looksLikeImage, prepareUploadFile } from "@/lib/prepare-image";
import { uploadDestination, withEarlierSaved } from "@/lib/upload-flow";
import { cancelUpload, readUploadedDocument, startUpload } from "./actions";

export type UploadStep = "idle" | "preparing" | "uploading" | "reading";

/**
 * Shared upload for the documents box, the expenses page, invoice import,
 * and the mobile header. Files stay on the active business: startUpload
 * writes business_id and storage policies follow that row.
 */
export function useDocumentUpload(businessId: string, mode: "document" | "invoice" = "document") {
  const router = useRouter();
  const [step, setStep] = useState<UploadStep>("idle");
  const [index, setIndex] = useState(0);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const run = useRef(0);
  const current = useRef<string | null>(null);
  const busyRef = useRef(false);

  function cancel() {
    run.current += 1;
    busyRef.current = false;
    const id = current.current;
    current.current = null;
    setStep("idle");
    setError(null);
    if (id) void cancelUpload(id);
  }

  async function uploadFiles(files: File[]) {
    if (!files.length || busyRef.current) return;
    if (mode === "invoice" && files.length > 1) {
      setError("Import one invoice at a time.");
      return;
    }
    setError(null);
    const batch = files;
    const mine = ++run.current;
    const stale = () => mine !== run.current;
    busyRef.current = true;
    setTotal(batch.length);
    const saved: string[] = [];
    try {
      for (let i = 0; i < batch.length; i++) {
        if (stale()) return;
        const original = batch[i]!;
        setIndex(i + 1);
        let file = original;
        if (looksLikeImage(original)) {
          setStep("preparing");
          file = await prepareUploadFile(original);
          if (stale()) return;
        }
        const problem = uploadFileError(file);
        if (problem) throw new Error(withEarlierSaved(problem, saved.length));
        setStep("uploading");

        const start = await startUpload({
          businessId,
          fileName: file.name,
          mimeType: file.type as DocumentMime,
          sizeBytes: file.size,
        });
        if (!start.ok) throw new Error(withEarlierSaved(start.error, saved.length));
        if (stale()) {
          void cancelUpload(start.documentId);
          return;
        }
        current.current = start.documentId;

        const supabase = createClient();
        const { error: upErr } = await supabase.storage.from("documents").upload(start.path, file, { contentType: file.type, upsert: false });
        if (stale()) return;
        if (upErr) {
          current.current = null;
          void cancelUpload(start.documentId);
          throw new Error(withEarlierSaved("The upload failed. Check your connection and try again.", saved.length));
        }

        setStep("reading");
        const read = await Promise.race([
          readUploadedDocument(start.documentId, mode === "invoice" ? "sales_invoice" : undefined),
          new Promise<{ ok: false; error: string }>((resolve) =>
            setTimeout(() => resolve({ ok: false, error: "Reading took too long. Open it from Documents to enter the details yourself, or try again." }), 120_000),
          ),
        ]);
        if (stale()) return;
        current.current = null;
        if (!read.ok) throw new Error(withEarlierSaved(read.error, saved.length));
        saved.push(start.documentId);
      }
      if (stale() || saved.length === 0) return;
      setStep("idle");
      router.push(uploadDestination(businessId, mode, saved));
    } catch (e) {
      if (stale()) return;
      current.current = null;
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setStep("idle");
    } finally {
      if (!stale()) busyRef.current = false;
    }
  }

  return {
    step,
    index,
    total,
    error,
    busy: step !== "idle",
    uploadFiles,
    cancel,
  };
}
