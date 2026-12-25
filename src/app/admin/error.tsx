"use client";

export default function AdminError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto w-full max-w-md space-y-4 p-6 pt-16">
      <h1 className="text-2xl font-semibold">This page couldn&apos;t load</h1>
      <p className="text-slate-600">The database didn&apos;t answer the way we expected. Nothing was changed.</p>
      <button onClick={reset} className="rounded-lg bg-sky-700 px-4 py-2.5 font-semibold text-white transition hover:bg-sky-800">Try again</button>
    </main>
  );
}
