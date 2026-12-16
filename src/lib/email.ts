import "server-only";
import { Resend } from "resend";
import { z } from "zod";

/**
 * Domains verified in the email service, comma-separated, e.g. "propixelit.ca".
 * Invoices are only ever sent from the business's own address, so a business
 * whose email domain isn't listed can't send yet.
 */
export function verifiedDomains(): string[] {
  return (process.env.EMAIL_VERIFIED_DOMAINS ?? "")
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
}

export type SenderCheck = { ok: true; from: string } | { ok: false; reason: "not_configured" | "no_email" | "unverified"; domain?: string };

/** Works out the From address for a business: its own email, on a verified domain. */
export function senderFor(businessName: string, businessEmail: string, domains = verifiedDomains()): SenderCheck {
  if (!process.env.RESEND_API_KEY) return { ok: false, reason: "not_configured" };
  const email = businessEmail.trim().toLowerCase();
  if (!z.email().safeParse(email).success) return { ok: false, reason: "no_email" };
  const domain = email.split("@")[1]!;
  if (!domains.includes(domain)) return { ok: false, reason: "unverified", domain };
  // Quotes and angle brackets would break the header; the name is shown as written otherwise.
  const name = businessName.replace(/["<>\r\n\\]/g, "").trim().slice(0, 80);
  return { ok: true, from: name ? `"${name}" <${email}>` : email };
}

export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

let client: Resend | null = null;

export async function sendEmail(msg: {
  from: string; to: string[]; cc: string[]; replyTo: string; subject: string; text: string; html: string;
  attachment: { filename: string; content: Buffer };
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  client ??= new Resend(process.env.RESEND_API_KEY);
  try {
    const { data, error } = await client.emails.send({
      from: msg.from,
      to: msg.to,
      cc: msg.cc.length ? msg.cc : undefined,
      replyTo: msg.replyTo,
      subject: msg.subject,
      text: msg.text,
      html: msg.html,
      attachments: [{ filename: msg.attachment.filename, content: msg.attachment.content }],
    });
    if (error || !data) {
      console.error("Email send failed", error?.name, error?.message);
      return { ok: false, error: error?.message ?? "unknown" };
    }
    return { ok: true, id: data.id };
  } catch (err) {
    console.error("Email send failed", err);
    return { ok: false, error: "network" };
  }
}
