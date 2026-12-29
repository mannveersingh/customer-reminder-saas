import { APP_NAME } from "../config";
import { escapeHtml } from "./orderEmails";
import { oneLine } from "./text";

const ROLE = { manager: "Manager", staff: "Staff" };

export function inviteEmail(shopName: string, role: "manager" | "staff", url: string): { subject: string; text: string; html: string } {
  const shop = oneLine(shopName);
  const lines = [
    `${shop} ne aapko ${APP_NAME} par ${ROLE[role]} banaya hai.`,
    "Neeche ka link kholo aur isi email se login karo. Account nahi hai to isi email se free account banao.",
    "Ye link 7 din chalega. Aap is dukaan mein kaam nahi karte to is email ko chhod do.",
  ];
  const p = (text: string) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.5;color:#374151">${escapeHtml(text)}</p>`;
  return {
    subject: `${shop}: aapko ${ROLE[role]} banaya gaya hai`,
    text: [...lines.slice(0, 2), url, lines[2], APP_NAME].join("\n\n"),
    html:
      `<!doctype html><html><body style="margin:0;padding:24px 12px;background:#f3f4f6;font-family:Arial,sans-serif">` +
      `<div style="max-width:520px;margin:0 auto;padding:24px;background:#ffffff;border-radius:16px">` +
      `<h1 style="margin:0 0 14px;font-size:22px;color:#111827">Dukaan mein jud jao</h1>${p(lines[0])}${p(lines[1])}` +
      `<p style="margin:0 0 18px"><a href="${escapeHtml(url)}" style="display:block;padding:14px;border-radius:12px;background:#15803d;color:#ffffff;font-size:17px;font-weight:bold;text-align:center;text-decoration:none">Dukaan se judo</a></p>` +
      `${p(lines[2])}<p style="margin:0;font-size:13px;color:#6b7280">${APP_NAME}</p></div></body></html>`,
  };
}
