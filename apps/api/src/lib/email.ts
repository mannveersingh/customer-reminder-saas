import { APP_NAME, SUPPORT_EMAIL } from "../config";
import type { Bindings } from "../types";
import { oneLine } from "./text";

// Sends one email through Zoho ZeptoMail (Zoho CPaaS, India). No SDK: it is one POST request.
// https://www.zoho.com/cpaas/help/api/email-sending.html

// `brand`: the sender's name instead of ours, for a Pro shop's customers.
export type Email = { to: string; toName?: string; brand?: string; subject: string; text: string; html: string };
export type SendResult = { ok: true } | { ok: false; reason: string };

export const emailConfigured = (env: Bindings) => Boolean(env.ZEPTOMAIL_API_KEY?.trim() && env.EMAIL_FROM?.trim());

// "ramesh@gmail.com" -> "r***@gmail.com": enough to recognise, not enough to write to.
export function maskEmail(email: string) {
  const at = email.lastIndexOf("@");
  return at < 1 ? "***@***" : `${email[0]}***@${email.slice(at + 1)}`;
}

// EMAIL_FROM is "orders@example.in". "Some Name <orders@example.in>" works too; the sender's
// name is always the brand (or the Pro shop's name).
export const senderAddress = (from: string) => /<([^<>\s]+)>\s*$/.exec(from)?.[1] ?? from.trim();

// Zoho shows the key together with the header's first word, so a key pasted with it works too.
const authorization = (key: string) => `Zoho-enczapikey ${key.trim().replace(/^Zoho-enczapikey\s+/i, "")}`;

// Tries once more if ZeptoMail could not be reached, was busy or had a problem of its own. An
// answer such as "bad key" or "sender not verified" would be the same again, so no retry.
export async function sendEmail(env: Bindings, email: Email): Promise<SendResult> {
  const name = oneLine(email.brand ?? "") || APP_NAME;
  const request = () =>
    fetch("https://cpaas.zoho.in/v1.1/email", {
      method: "POST",
      headers: { Authorization: authorization(env.ZEPTOMAIL_API_KEY!), "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        from: { address: senderAddress(env.EMAIL_FROM!), name },
        to: [{ email_address: { address: email.to, name: oneLine(email.toName ?? "") } }],
        reply_to: [{ address: SUPPORT_EMAIL, name }],
        subject: oneLine(email.subject).slice(0, 200),
        htmlbody: email.html,
        textbody: email.text,
      }),
      signal: AbortSignal.timeout(8000),
    });

  let reason = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await request();
      if (res.ok) return { ok: true };
      reason = `http_${res.status}`; // ZeptoMail's message can contain the address, so it is not logged
      if (res.status < 500 && res.status !== 429) break;
    } catch {
      reason = "unreachable";
    }
  }
  return { ok: false, reason };
}
