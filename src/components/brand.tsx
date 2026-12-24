import Image from "next/image";
import Link from "next/link";
import { BUILDER_NAME, BUILDER_URL, PRODUCT_NAME } from "@/lib/brand";

/** Horizontal logo (emblem + name), drawn for light backgrounds. */
const LOGO_RATIO = 908 / 236;

export function Wordmark({ href, size = "md", heading = false }: { href?: string; size?: "md" | "lg"; heading?: boolean }) {
  const h = size === "lg" ? 40 : 32;
  const cls = "inline-flex items-center";
  const inner = (
    <Image
      src="/brand/ledgerroll-horizontal-light.svg"
      alt={PRODUCT_NAME}
      width={Math.round(h * LOGO_RATIO)}
      height={h}
      unoptimized
    />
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
