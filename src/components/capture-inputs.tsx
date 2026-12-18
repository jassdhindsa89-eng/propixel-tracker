"use client";
import { CameraIcon, UploadIcon } from "@/components/icons";

/** Rear camera. The separate file input keeps PDFs and gallery picks available. */
export const CAMERA_ACCEPT = "image/*";
export const CAMERA_CAPTURE = "environment" as const;

const tap =
  "inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition focus-within:ring-2 focus-within:ring-sky-600/40 sm:w-auto";

type Props = {
  disabled?: boolean;
  /** File picker may select several documents. The camera always takes one photo. */
  multiple?: boolean;
  fileAccept: string;
  onPick: (files: File[]) => void;
  cameraLabel?: string;
  fileLabel?: string;
  /** Icon button for the mobile header. */
  variant?: "pair" | "camera";
  busy?: boolean;
};

function take(input: HTMLInputElement, list: FileList | null, onPick: (files: File[]) => void) {
  const files = list ? Array.from(list) : [];
  input.value = "";
  if (files.length) onPick(files);
}

export function CaptureInputs({
  disabled = false,
  multiple = false,
  fileAccept,
  onPick,
  cameraLabel = "Take photo",
  fileLabel = "Upload file",
  variant = "pair",
  busy = false,
}: Props) {
  const camera = (
    <input
      type="file"
      accept={CAMERA_ACCEPT}
      capture={CAMERA_CAPTURE}
      disabled={disabled}
      className="sr-only"
      onChange={(e) => take(e.currentTarget, e.target.files, onPick)}
    />
  );

  if (variant === "camera") {
    return (
      <label className={`grid size-11 shrink-0 place-items-center rounded-lg text-sky-800 transition hover:bg-sky-50 focus-within:ring-2 focus-within:ring-sky-600/40 ${disabled ? "cursor-wait opacity-60" : "cursor-pointer"}`}>
        {busy ? <span className="size-5 animate-spin rounded-full border-2 border-sky-200 border-t-sky-700" aria-hidden="true" /> : <CameraIcon />}
        <span className="sr-only">{cameraLabel}</span>
        {camera}
      </label>
    );
  }

  return (
    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
      <label className={`${tap} bg-sky-700 text-white shadow-sm hover:bg-sky-800 ${disabled ? "cursor-wait opacity-60" : ""}`}>
        <CameraIcon />
        {cameraLabel}
        {camera}
      </label>
      <label className={`${tap} border border-slate-300 bg-white text-slate-800 hover:border-sky-600 hover:bg-slate-50 ${disabled ? "cursor-wait opacity-60" : ""}`}>
        <UploadIcon />
        {fileLabel}
        <input
          type="file"
          accept={fileAccept}
          multiple={multiple}
          disabled={disabled}
          className="sr-only"
          onChange={(e) => take(e.currentTarget, e.target.files, onPick)}
        />
      </label>
    </div>
  );
}
