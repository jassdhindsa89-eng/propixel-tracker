import type { ReactNode } from "react";
import Link from "next/link";
import { BuiltBy, Wordmark } from "@/components/brand";
import { BuildingIcon, CameraIcon, CarIcon, CheckIcon, InvoiceIcon, ReceiptIcon, ShieldIcon } from "@/components/icons";
import { FeatureTour, type TourTab } from "@/components/landing/feature-tour";
import { MileageEstimator } from "@/components/landing/mileage-estimator";
import { SIGN_UP_PATH } from "@/lib/auth-rules";
import { PRODUCT_DESCRIPTION, PRODUCT_NAME } from "@/lib/brand";

export const metadata = {
  title: { absolute: `${PRODUCT_NAME}: invoices, expenses and mileage for Canadian small businesses` },
  description: PRODUCT_DESCRIPTION,
};

/**
 * "Sign in": signed-out visitors who open /app are sent to the sign-in form
 * first, and anyone already signed in goes straight to their business.
 */
const SIGN_IN_HREF = "/app";
/** "Get started": the dedicated create-account page (/signup). */
const GET_STARTED_HREF = SIGN_UP_PATH;

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700";
const primaryButton = `inline-flex min-h-11 items-center justify-center rounded-lg bg-sky-700 px-5 font-medium text-white hover:bg-sky-800 ${focusRing}`;
const secondaryButton = `inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-5 font-medium text-slate-800 hover:border-sky-700 hover:text-sky-800 ${focusRing}`;

/** Marks made-up sample content so nobody reads it as a real customer. */
function ExampleBadge() {
  return (
    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-amber-900">
      Example
    </span>
  );
}

function PreviewCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <figure className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <figcaption className="mb-4 flex items-center justify-between gap-3">
        <span className="text-sm font-semibold text-slate-800">{title}</span>
        <ExampleBadge />
      </figcaption>
      {children}
    </figure>
  );
}

function Panel({ icon, title, points, preview }: { icon: ReactNode; title: string; points: string[]; preview: ReactNode }) {
  return (
    <div className="grid gap-6 md:grid-cols-2 md:items-start">
      <div>
        <h3 className="flex items-center gap-2 text-xl font-semibold text-slate-900">
          <span className="text-sky-700">{icon}</span>
          {title}
        </h3>
        <ul className="mt-4 space-y-3">
          {points.map((p) => (
            <li key={p} className="flex gap-3 text-slate-700">
              <CheckIcon className="mt-0.5 shrink-0 text-sky-700" />
              <span>{p}</span>
            </li>
          ))}
        </ul>
      </div>
      {preview}
    </div>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 py-1.5 text-sm ${strong ? "border-t border-slate-200 pt-2 font-semibold text-slate-900" : "text-slate-700"}`}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

const TOUR: TourTab[] = [
  {
    id: "read",
    label: "Read documents",
    panel: (
      <Panel
        icon={<CameraIcon />}
        title="Snap it, check it, save it"
        points={[
          "Upload a PDF or image, or take a photo of a receipt on your phone.",
          "AI reads the vendor, date, amounts and each sales tax.",
          "You check every field on a review screen before anything is saved.",
        ]}
        preview={
          <PreviewCard title="What the reader found">
            <dl>
              <Row label="Vendor" value="Sample Hardware Co." />
              <Row label="Date" value="2026-03-14" />
              <Row label="Category" value="Office supplies" />
              <Row label="Subtotal" value="$120.00" />
              <Row label="GST" value="$6.00" />
              <Row label="PST" value="$8.40" />
              <Row label="Total" value="$134.40" strong />
            </dl>
          </PreviewCard>
        }
      />
    ),
  },
  {
    id: "expenses",
    label: "Expenses",
    panel: (
      <Panel
        icon={<ReceiptIcon />}
        title="A ledger you can hand to your accountant"
        points={[
          "Every expense in one ledger, with categories and the tax paid.",
          "Reports by category for the year.",
          "Export to Excel or CSV, and import from a spreadsheet.",
        ]}
        preview={
          <PreviewCard title="Expenses this month">
            <table className="w-full text-sm">
              <caption className="sr-only">Example expenses</caption>
              <thead>
                <tr className="text-left text-slate-600">
                  <th scope="col" className="pb-2 font-medium">Vendor</th>
                  <th scope="col" className="pb-2 font-medium">Category</th>
                  <th scope="col" className="pb-2 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="text-slate-800">
                {[
                  ["Sample Hardware Co.", "Office supplies", "$134.40"],
                  ["Example Print Shop", "Advertising & marketing", "$89.60"],
                  ["Demo Insurance", "Insurance", "$210.00"],
                ].map(([v, c, t]) => (
                  <tr key={v} className="border-t border-slate-100">
                    <td className="py-2 pr-2">{v}</td>
                    <td className="py-2 pr-2 text-slate-600">{c}</td>
                    <td className="py-2 text-right tabular-nums">{t}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </PreviewCard>
        }
      />
    ),
  },
  {
    id: "invoices",
    label: "Invoices",
    panel: (
      <Panel
        icon={<InvoiceIcon />}
        title="Invoices that look like your business"
        points={[
          "Your own logo, colours and layout on a PDF invoice.",
          "Email invoices to clients, record payments and see what is still owed.",
          "Profit reports and a GST/HST return worksheet with the CRA return lines.",
          "Import an existing invoice from a PDF, and the client is added for you.",
        ]}
        preview={
          <PreviewCard title="Invoice INV-0001">
            <dl>
              <Row label="Client" value="Example Client Ltd." />
              <Row label="Status" value="Outstanding" />
              <Row label="Due" value="2026-04-30" />
              <Row label="Paid so far" value="$500.00" />
              <Row label="Still owed" value="$550.00" strong />
            </dl>
          </PreviewCard>
        }
      />
    ),
  },
  {
    id: "mileage",
    label: "Mileage",
    panel: (
      <Panel
        icon={<CarIcon />}
        title="A CRA-style mileage logbook"
        points={[
          "Log each business trip with the purpose, distance or odometer readings.",
          "The per-km allowance is split at 5,000 km for you, and the count resets each January.",
          "Export the logbook to CSV with a totals row.",
        ]}
        preview={
          <PreviewCard title="Logbook">
            <table className="w-full text-sm">
              <caption className="sr-only">Example trips</caption>
              <thead>
                <tr className="text-left text-slate-600">
                  <th scope="col" className="pb-2 font-medium">Date</th>
                  <th scope="col" className="pb-2 font-medium">Purpose</th>
                  <th scope="col" className="pb-2 text-right font-medium">km</th>
                </tr>
              </thead>
              <tbody className="text-slate-800">
                {[
                  ["2026-03-02", "Client site visit", "42"],
                  ["2026-03-05", "Supplier pickup", "18"],
                  ["2026-03-09", "Client meeting", "65"],
                ].map(([d, p, k]) => (
                  <tr key={d} className="border-t border-slate-100">
                    <td className="py-2 pr-2 tabular-nums">{d}</td>
                    <td className="py-2 pr-2">{p}</td>
                    <td className="py-2 text-right tabular-nums">{k}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </PreviewCard>
        }
      />
    ),
  },
  {
    id: "businesses",
    label: "Several businesses",
    panel: (
      <Panel
        icon={<BuildingIcon />}
        title="One login, separate books"
        points={[
          "Keep a corporation and a sole-proprietor (T2125) business under one login.",
          "Each business has its own clients, invoices, expenses and trips.",
          "Their records never mix. Switch between them from the menu.",
        ]}
        preview={
          <PreviewCard title="Your businesses">
            <ul className="space-y-2 text-sm">
              {["Example Holdings Ltd.", "Example Consulting (sole proprietor)"].map((b, i) => (
                <li
                  key={b}
                  className={`flex items-center justify-between rounded-lg px-3 py-2 ${i === 0 ? "bg-sky-50 text-sky-900 ring-1 ring-sky-200" : "text-slate-700"}`}
                >
                  {b}
                  {i === 0 && (
                    <>
                      <CheckIcon className="text-sky-700" />
                      <span className="sr-only">(open now)</span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </PreviewCard>
        }
      />
    ),
  },
];

const STEPS = [
  { title: "Add your business", body: "Name your business and pick your province to set it up." },
  { title: "Send in your paperwork", body: "Upload receipts and bills, or take a photo with your phone." },
  { title: "Check and keep", body: "Confirm what was read, then send invoices, track expenses and log trips." },
];

const TRUST = [
  { title: "Two-step sign-in for everyone", body: "Every account uses an authenticator app code as well as a password." },
  { title: "Stored in Canada", body: "Your records and files are kept in a Canadian data centre." },
  { title: "Businesses kept apart", body: "The database itself checks that each record belongs to a business you are a member of." },
];

const FAQ: { q: string; a: ReactNode }[] = [
  {
    q: "Who is LedgerRoll for?",
    a: "Canadian small businesses and sole proprietors who want invoices, expenses, sales tax and mileage in one place, instead of separate spreadsheets.",
  },
  {
    q: "Are a business's records kept separate?",
    a: "Each business in LedgerRoll keeps its own clients, invoices, expenses and trips, separate from any other business. Their records never mix.",
  },
  {
    q: "Do I need an authenticator app?",
    a: "Yes. LedgerRoll asks for a code from an authenticator app when you sign in. You set it up the first time you sign in.",
  },
  {
    q: "Where is my data kept?",
    a: "Your records and uploaded files are stored in Canada. When you ask LedgerRoll to read a document, only that document is sent to an AI service, which may process it outside Canada.",
  },
  {
    q: "Can I get my records out?",
    a: "Yes. Expenses export to Excel or CSV, the mileage logbook exports to CSV, and invoices are PDFs.",
  },
  {
    q: "Is the mileage estimate on this page tax advice?",
    a: "No. It is a worked example of CRA’s published per-km rates. Ask your accountant about your own situation.",
  },
];

export default function Home() {
  return (
    <>
      <a
        href="#main"
        className={`sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sky-800 focus:shadow ${focusRing}`}
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Wordmark href="/" />
          <nav aria-label="Main" className="flex items-center gap-1 sm:gap-4">
            <ul className="hidden items-center gap-4 text-sm text-slate-700 md:flex">
              <li><a href="#features" className={`rounded px-1 hover:text-sky-800 ${focusRing}`}>Features</a></li>
              <li><a href="#mileage" className={`rounded px-1 hover:text-sky-800 ${focusRing}`}>Mileage estimate</a></li>
              <li><a href="#faq" className={`rounded px-1 hover:text-sky-800 ${focusRing}`}>Questions</a></li>
            </ul>
            <Link href={SIGN_IN_HREF} className={`${secondaryButton} text-sm`}>Sign in</Link>
          </nav>
        </div>
      </header>

      <main id="main" className="flex-1">
        <section className="bg-gradient-to-b from-white to-slate-50" aria-labelledby="hero-title">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
            <p className="text-sm font-semibold uppercase tracking-wide text-sky-700">For Canadian small businesses</p>
            <h1 id="hero-title" className="mt-3 max-w-3xl text-4xl font-semibold tracking-tight text-slate-900 sm:text-5xl">
              Invoices, expenses and mileage, in one place.
            </h1>
            <p className="mt-5 max-w-2xl text-lg text-slate-600">
              {PRODUCT_NAME} reads your receipts, keeps your GST/PST straight, sends your invoices and logs your business
              kilometres, so your records are ready when tax time comes.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href={GET_STARTED_HREF} className={primaryButton}>Get started</Link>
              <a href="#features" className={secondaryButton}>See what it does</a>
            </div>
          </div>
        </section>

        <section id="features" className="scroll-mt-20 border-t border-slate-200 bg-white" aria-labelledby="features-title">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <h2 id="features-title" className="text-3xl font-semibold tracking-tight text-slate-900">What it does</h2>
            <p className="mt-3 max-w-2xl text-slate-600">
              Pick a part to see it. The names and amounts in these previews are made up.
            </p>
            <div className="mt-8">
              <FeatureTour label="LedgerRoll features" tabs={TOUR} />
            </div>
          </div>
        </section>

        <section className="border-t border-slate-200" aria-labelledby="steps-title">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <h2 id="steps-title" className="text-3xl font-semibold tracking-tight text-slate-900">How it works</h2>
            <ol className="mt-8 grid gap-4 md:grid-cols-3">
              {STEPS.map((s, i) => (
                <li key={s.title} className="rounded-2xl border border-slate-200 bg-white p-6 hover:shadow-md motion-safe:transition-shadow">
                  <span className="flex size-9 items-center justify-center rounded-full bg-sky-700 font-semibold text-white" aria-hidden="true">
                    {i + 1}
                  </span>
                  <h3 className="mt-4 font-semibold text-slate-900">{s.title}</h3>
                  <p className="mt-2 text-slate-600">{s.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="mileage" className="scroll-mt-20 border-t border-slate-200 bg-white" aria-labelledby="mileage-title">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 md:grid-cols-2">
            <div>
              <h2 id="mileage-title" className="text-3xl font-semibold tracking-tight text-slate-900">Try the mileage maths</h2>
              <p className="mt-3 text-slate-600">
                CRA sets one per-km rate for the first 5,000 business kilometres in a year and a lower rate after that. The{" "}
                {PRODUCT_NAME} logbook does this split for every trip. Move the slider or type a number to see a worked example.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <MileageEstimator />
            </div>
          </div>
        </section>

        <section className="border-t border-slate-200" aria-labelledby="trust-title">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <h2 id="trust-title" className="flex items-center gap-2 text-3xl font-semibold tracking-tight text-slate-900">
              <ShieldIcon width={28} height={28} className="text-sky-700" />
              Built to keep your books private
            </h2>
            <ul className="mt-8 grid gap-4 md:grid-cols-3">
              {TRUST.map((t) => (
                <li key={t.title} className="rounded-2xl border border-slate-200 bg-white p-6">
                  <h3 className="font-semibold text-slate-900">{t.title}</h3>
                  <p className="mt-2 text-slate-600">{t.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="faq" className="scroll-mt-20 border-t border-slate-200 bg-white" aria-labelledby="faq-title">
          <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
            <h2 id="faq-title" className="text-3xl font-semibold tracking-tight text-slate-900">Questions</h2>
            <div className="mt-8 divide-y divide-slate-200 rounded-2xl border border-slate-200">
              {FAQ.map((f) => (
                <details key={f.q} className="group">
                  <summary
                    className={`flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 rounded-2xl px-5 py-4 font-medium text-slate-900 hover:text-sky-800 [&::-webkit-details-marker]:hidden ${focusRing}`}
                  >
                    {f.q}
                    <span
                      className="text-xl leading-none text-sky-700 motion-safe:transition-transform group-open:rotate-45"
                      aria-hidden="true"
                    >
                      +
                    </span>
                  </summary>
                  <p className="px-5 pb-5 text-slate-600">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="border-t border-slate-200" aria-labelledby="cta-title">
          <div className="mx-auto max-w-6xl px-4 py-16 text-center sm:px-6">
            <h2 id="cta-title" className="text-3xl font-semibold tracking-tight text-slate-900">Ready to tidy up your books?</h2>
            <p className="mx-auto mt-3 max-w-xl text-slate-600">Create an account, set up your authenticator app and add your first business.</p>
            <div className="mt-8 flex justify-center">
              <Link href={GET_STARTED_HREF} className={primaryButton}>Get started</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="text-sm text-slate-600">{PRODUCT_DESCRIPTION}</p>
          <BuiltBy />
        </div>
      </footer>
    </>
  );
}
