import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { BuiltBy, Wordmark } from "@/components/brand";
import { CheckIcon, ShieldIcon } from "@/components/icons";
import { authPageHref, SIGN_IN_PATH } from "@/lib/auth-rules";
import { PRODUCT_DESCRIPTION, PRODUCT_NAME } from "@/lib/brand";
import { SignupForm } from "./signup-form";

export const metadata = { title: "Create account" };

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700";

const HIGHLIGHTS: { title: string; body: string }[] = [
  {
    title: "Built for Canadian small businesses",
    body: "Invoices, receipts, GST/HST and PST, and a CRA-style mileage logbook in one place.",
  },
  {
    title: "Your data is stored in Canada",
    body: "Your records and uploaded files are kept in a Canadian data centre.",
  },
  {
    title: "Protected with two-step sign-in",
    body: "Every account uses a code from an authenticator app as well as a password.",
  },
];

/** What really happens after "Create account" (signUp, /auth/confirm, /mfa, account review, /app). */
const SIGN_UP_STEPS: { title: string; body: ReactNode }[] = [
  {
    title: "Confirm your email",
    body: "We email you a link. Open it to confirm your address and continue.",
  },
  {
    title: "Set up your authenticator app",
    body: "Scan a QR code with an app such as Microsoft Authenticator, Google Authenticator or 1Password, then enter the 6-digit code.",
  },
  {
    title: "Add your business",
    body: "Name your business and pick your province to get started.",
  },
];

async function Form({ searchParams }: { searchParams: PageProps<"/signup">["searchParams"] }) {
  const { next } = await searchParams;
  return <SignupForm signInHref={authPageHref(SIGN_IN_PATH, next)} />;
}

async function HeaderSignIn({ searchParams }: { searchParams: PageProps<"/signup">["searchParams"] }) {
  const { next } = await searchParams;
  return <SignInLink href={authPageHref(SIGN_IN_PATH, next)} />;
}

function SignInLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className={`inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:border-sky-700 hover:text-sky-800 ${focusRing}`}
    >
      Sign in
    </Link>
  );
}

export default function SignupPage({ searchParams }: PageProps<"/signup">) {
  return (
    <>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Wordmark href="/" />
          <Suspense fallback={<SignInLink href={SIGN_IN_PATH} />}>
            <HeaderSignIn searchParams={searchParams} />
          </Suspense>
        </div>
      </header>

      <main id="main" className="flex-1 bg-gradient-to-b from-white to-slate-50">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-10 sm:px-6 sm:py-16 md:grid-cols-2 md:items-start md:gap-14">
          <section aria-labelledby="signup-title" className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 md:order-last">
            <h1 id="signup-title" className="text-2xl font-semibold tracking-tight text-slate-900">Create your account</h1>
            <p className="mt-2 text-sm text-slate-600">No credit card required to get started.</p>
            <div className="mt-6">
              <Suspense fallback={<p className="text-slate-600">Loading…</p>}>
                <Form searchParams={searchParams} />
              </Suspense>
            </div>
          </section>

          <section aria-labelledby="why-title">
            <p className="text-sm font-semibold uppercase tracking-wide text-sky-700">For Canadian small businesses</p>
            <h2 id="why-title" className="mt-3 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
              Get your books in order with {PRODUCT_NAME}.
            </h2>
            <ul className="mt-6 space-y-4">
              {HIGHLIGHTS.map((h) => (
                <li key={h.title} className="flex gap-3">
                  <CheckIcon className="mt-0.5 shrink-0 text-sky-700" />
                  <div>
                    <p className="font-medium text-slate-900">{h.title}</p>
                    <p className="text-slate-600">{h.body}</p>
                  </div>
                </li>
              ))}
            </ul>

            <div className="mt-10 rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
                <ShieldIcon className="text-sky-700" />
                What happens next
              </h2>
              <ol className="mt-5 space-y-5">
                {SIGN_UP_STEPS.map((s, i) => (
                  <li key={s.title} className="flex gap-4">
                    <span
                      className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sky-700 text-sm font-semibold text-white"
                      aria-hidden="true"
                    >
                      {i + 1}
                    </span>
                    <div>
                      <h3 className="font-medium text-slate-900">
                        <span className="sr-only">Step {i + 1}: </span>
                        {s.title}
                      </h3>
                      <p className="mt-1 text-sm text-slate-600">{s.body}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </section>
        </div>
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
