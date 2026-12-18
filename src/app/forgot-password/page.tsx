import { BuiltBy, Wordmark } from "@/components/brand";
import { ForgotForm } from "./forgot-form";

export const metadata = { title: "Reset your password" };

export default function ForgotPasswordPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col p-6 pt-16">
      <Wordmark href="/login" />
      <h1 className="mb-6 mt-8 text-2xl font-semibold">Reset your password</h1>
      <ForgotForm />
      <BuiltBy className="mt-auto pt-10" />
    </main>
  );
}
