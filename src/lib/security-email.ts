import "server-only";
import { Resend } from "resend";
import { escapeHtml, verifiedDomains } from "./email";

/** "LedgerRoll <no-reply@first-verified-domain>", or null when email isn't set up. */
export function securitySender(domains = verifiedDomains()): string | null {
  if (!process.env.RESEND_API_KEY) return null;
  const domain = domains[0];
  return domain ? `LedgerRoll <no-reply@${domain}>` : null;
}

let client: Resend | null = null;

/**
 * Best-effort security alert. Never throws: a missing key or domain, or a
 * failed send, is logged and ignored, so sign-in never depends on email.
 */
export async function sendSecurityAlert(msg: { to: string; subject: string; lines: string[] }): Promise<void> {
  try {
    const from = securitySender();
    if (!from) {
      console.warn("Security alert not sent: RESEND_API_KEY or EMAIL_VERIFIED_DOMAINS is not set");
      return;
    }
    client ??= new Resend(process.env.RESEND_API_KEY);
    const { error } = await client.emails.send({
      from,
      to: [msg.to],
      subject: msg.subject,
      text: msg.lines.join("\n\n"),
      html: msg.lines.map((l) => `<p>${escapeHtml(l)}</p>`).join(""),
    });
    if (error) console.error("Security alert send failed", error.name, error.message);
  } catch (err) {
    console.error("Security alert send failed", err);
  }
}
