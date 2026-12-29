import { APP_NAME } from "../config";
import type { Bindings } from "../types";
import { oneLine } from "./text";

// Sends one email through Brevo's transactional API. No SDK: it is one POST request.

export type Email = { to: string; subject: string; text: string; html: string };
export type SendResult = { ok: true } | { ok: false; reason: string };

export const emailConfigured = (env: Bindings) => Boolean(env.BREVO_API_KEY?.trim() && env.EMAIL_FROM?.trim());

// "ramesh@gmail.com" -> "r***@gmail.com": enough to recognise, not enough to write to.
export function maskEmail(email: string) {
  const at = email.lastIndexOf("@");
  return at < 1 ? "***@***" : `${email[0]}***@${email.slice(at + 1)}`;
}

// EMAIL_FROM is "orders@example.in" or "Shop Name <orders@example.in>".
export function parseSender(from: string) {
  const named = /^\s*"?([^"<]*?)"?\s*<([^<>\s]+)>\s*$/.exec(from);
  return named ? { name: named[1] || APP_NAME, email: named[2] } : { name: APP_NAME, email: from.trim() };
}

// Tries once more if Brevo could not be reached, was busy or had a problem of its own. An
// answer such as "bad key" or "sender not verified" would be the same again, so no retry.
export async function sendEmail(env: Bindings, email: Email): Promise<SendResult> {
  const request = () =>
    fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": env.BREVO_API_KEY!.trim(), "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        sender: parseSender(env.EMAIL_FROM!),
        to: [{ email: email.to }],
        subject: oneLine(email.subject).slice(0, 200),
        textContent: email.text,
        htmlContent: email.html,
      }),
      signal: AbortSignal.timeout(8000),
    });

  let reason = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await request();
      if (res.ok) return { ok: true };
      reason = `http_${res.status}`; // Brevo's message can contain the address, so it is not logged
      if (res.status < 500 && res.status !== 429) break;
    } catch {
      reason = "unreachable";
    }
  }
  return { ok: false, reason };
}
