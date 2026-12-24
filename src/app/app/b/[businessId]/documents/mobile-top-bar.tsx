"use client";
import Link from "next/link";
import Image from "next/image";
import { MenuIcon } from "@/components/icons";
import { PRODUCT_NAME } from "@/lib/brand";
import { CaptureInputs } from "@/components/capture-inputs";
import { uploadStatusLabel } from "@/lib/upload-flow";
import { useDocumentUpload } from "./use-document-upload";

/** Mobile chrome: menu, LedgerRoll mark, and a one-tap camera for this business. */
export function MobileTopBar({ businessId, onOpenMenu }: { businessId: string; onOpenMenu: () => void }) {
  const upload = useDocumentUpload(businessId, "document");
  const show = upload.busy || upload.error;
  return (
    <div className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur lg:hidden print:hidden">
      <div className="flex items-center gap-2 px-3 py-2">
        <button type="button" aria-label="Open menu" onClick={onOpenMenu} className="grid size-11 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-slate-100">
          <MenuIcon />
        </button>
        <Link href={`/app/b/${businessId}`} aria-label={`${PRODUCT_NAME} overview`} className="flex min-w-0 flex-1 items-center">
          <Image src="/brand/ledgerroll-horizontal-light.svg" alt="" width={108} height={28} className="h-7 w-auto max-w-full" unoptimized />
        </Link>
        <CaptureInputs
          variant="camera"
          busy={upload.busy}
          disabled={upload.busy}
          fileAccept="image/*"
          cameraLabel="Take a photo of a receipt, invoice, or document"
          onPick={(files) => void upload.uploadFiles(files)}
        />
      </div>
      {show && (
        <div className="space-y-2 border-t border-slate-100 px-4 py-2">
          {upload.busy && upload.step !== "idle" && (
            <>
              <div className="flex items-center gap-3">
                <p className="min-w-0 flex-1 text-sm text-slate-700" aria-live="polite">{uploadStatusLabel(upload.step, upload.index, upload.total)}</p>
                <button type="button" onClick={upload.cancel} className="min-h-11 shrink-0 rounded-lg px-3 text-sm font-medium text-slate-700 hover:bg-slate-100">
                  Cancel
                </button>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
                <div className={`h-full ${upload.step === "reading" ? "w-2/3" : "w-1/3"} animate-pulse bg-sky-500`} />
              </div>
            </>
          )}
          {upload.error && <p role="alert" className="text-sm text-red-700">{upload.error}</p>}
        </div>
      )}
    </div>
  );
}
