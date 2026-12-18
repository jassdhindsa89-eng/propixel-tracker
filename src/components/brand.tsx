import Link from "next/link";
import { BUILDER_NAME, BUILDER_URL, PRODUCT_NAME } from "@/lib/brand";

/** Rounded ledger mark in the app's sky colour. */
export function Mark({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="8" className="fill-sky-700" />
      <path d="M8.5 11.5h15M8.5 16h15M8.5 20.5h9" stroke="white" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark({ href, size = "md", heading = false }: { href?: string; size?: "md" | "lg"; heading?: boolean }) {
  const cls = `inline-flex items-center gap-2.5 font-semibold tracking-tight text-slate-900 ${size === "lg" ? "text-2xl" : "text-base"}`;
  const inner = (
    <>
      <Mark className={size === "lg" ? "size-9" : "size-8"} />
      <span>{PRODUCT_NAME}</span>
    </>
  );
  if (heading) return <h1 className={cls}>{inner}</h1>;
  if (href) return <Link href={href} className={`${cls} rounded-lg outline-offset-4`}>{inner}</Link>;
  return <p className={cls}>{inner}</p>;
}

/** Credit line. Opens Pro Pixel IT in a new tab. */
export function BuiltBy({ className = "" }: { className?: string }) {
  return (
    <p className={`text-xs text-slate-500 ${className}`}>
      Built by{" "}
      <a
        href={BUILDER_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-slate-600 underline decoration-slate-300 underline-offset-2 hover:text-sky-800 hover:decoration-sky-800"
      >
        {BUILDER_NAME}
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    </p>
  );
}

/** About line used at the bottom of Business details and Invoice design. */
export function ProductAbout() {
  return (
    <footer className="border-t border-slate-200 pt-6">
      <p className="text-sm text-slate-600">{PRODUCT_NAME} keeps invoices, GST/PST, receipts, and expenses for Canadian small businesses.</p>
      <BuiltBy className="mt-2" />
    </footer>
  );
}
