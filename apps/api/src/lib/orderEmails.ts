import { APP_NAME, APP_TAGLINE, SUPPORT_EMAIL } from "../config";
import { formatPaise, formatPhone, upiLink, type PlacedOrder } from "./orderText";
import { oneLine } from "./text";

// The order emails, in simple Hinglish: HTML with inline styles only (email apps drop the rest)
// and the same as plain text. Everything that people typed goes through escapeHtml().

export type EmailKind =
  | "order_placed_owner"
  | "order_placed_customer"
  | "payment_claimed"
  | "payment_verified"
  | "payment_received_owner"
  | "order_confirmed"
  | "order_delivered"
  | "order_cancelled";

// order_for_email() in supabase/migrations/0009_brand_product.sql
export type EmailOrder = PlacedOrder & {
  status: "new" | "confirmed" | "delivered" | "cancelled";
  payment_status: "pending" | "partial" | "paid";
  payment_claim: "unpaid" | "payment_claimed" | "verified" | "rejected";
  utr_last4: string | null;
  customer_email: string | null;
  owner_email: string | null;
  slug: string;
  paid_online: boolean; // through the shop's Razorpay account
  online_payment: "live" | "test" | null;
  // From 0012_shop_domains.sql; missing before it has run.
  white_label?: boolean; // a Pro shop: its customers don't see our name
  domain?: string | null; // the shop's own domain, if it works
};

export const goesToOwner = (kind: EmailKind) => kind === "order_placed_owner" || kind === "payment_claimed" || kind === "payment_received_owner";

const GREEN = "#15803d";
const TONES = {
  gray: "background:#f3f4f6;color:#1f2937",
  amber: "background:#fef3c7;color:#78350f",
  green: "background:#dcfce7;color:#166534",
  red: "background:#fee2e2;color:#991b1b",
};

function paymentState(o: EmailOrder): { tone: keyof typeof TONES; label: string; text: string } {
  if (o.payment_claim === "verified" && o.paid_online) return { tone: "green", label: "Paid online", text: "Payment Razorpay se mil gaya." };
  if (o.payment_claim === "verified") return { tone: "green", label: "Verified", text: "Dukaan ne payment check karke confirm kar diya." };
  if (o.payment_status === "paid") return { tone: "green", label: "Paid", text: "Dukaan ko payment mil gaya." };
  if (o.payment_claim === "payment_claimed") return { tone: "amber", label: "Payment claimed", text: "Dukaan check karke confirm karegi." };
  if (o.payment_claim === "rejected") return { tone: "red", label: "Payment nahi mila", text: "Dukaan ko ye payment nahi mila." };
  if (o.payment_status === "partial") return { tone: "amber", label: "Part paid", text: "Thoda payment mila hai, baaki dena hai." };
  return { tone: "gray", label: "Unpaid", text: "Abhi payment nahi hua." };
}

export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// "main" is the filled button.
type EmailButton = { label: string; url: string; main?: boolean };
type Content = {
  subject: string;
  shop: string;
  title: string;
  lines: string[]; // paragraphs under the title
  order: EmailOrder;
  unbranded?: boolean; // only the shop's name
  facts?: [label: string, value: string][];
  after?: string[]; // paragraphs under the order
  buttons: (EmailButton | null)[];
};

const paragraph = (text: string) => `<p style="margin:0 0 12px;font-size:16px;line-height:1.5;color:#374151">${escapeHtml(text).replace(/\n/g, "<br>")}</p>`;

function itemsTable(o: EmailOrder) {
  const cell = "padding:10px 0;border-bottom:1px solid #e5e7eb;font-size:15px;line-height:1.4;vertical-align:top";
  const head = "padding:0 0 6px;border-bottom:2px solid #e5e7eb;font-size:13px;font-weight:bold;color:#6b7280";
  const rows = o.items.map(
    (i) =>
      `<tr><td align="left" style="${cell};color:#111827;word-break:break-word"><strong>${escapeHtml(i.name)}</strong>` +
      `<br><span style="font-size:13px;color:#6b7280">${escapeHtml(formatPaise(i.price_paise))}${i.unit ? ` / ${escapeHtml(i.unit)}` : ""}</span></td>` +
      `<td align="center" style="${cell};padding-left:8px;padding-right:8px;color:#111827">${escapeHtml(String(i.qty))}</td>` +
      `<td align="right" style="${cell};color:#111827;white-space:nowrap">${escapeHtml(formatPaise(i.line_paise))}</td></tr>`,
  );
  return (
    `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse">` +
    `<tr><th align="left" style="${head}">Saaman</th><th align="center" style="${head};padding-left:8px;padding-right:8px">Qty</th><th align="right" style="${head}">Price</th></tr>` +
    rows.join("") +
    `</table>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:12px 0 16px"><tr>` +
    `<td align="left" style="padding:12px 14px;background:#f0fdf4;border-radius:8px 0 0 8px;font-size:17px;font-weight:bold;color:#166534">Total</td>` +
    `<td align="right" style="padding:12px 14px;background:#f0fdf4;border-radius:0 8px 8px 0;font-size:20px;font-weight:bold;color:#166534;white-space:nowrap">${escapeHtml(formatPaise(o.total_paise))}</td>` +
    `</tr></table>`
  );
}

function buttonHtml({ label, url, main }: EmailButton) {
  const look = main ? `background:${GREEN};color:#ffffff` : `background:#ffffff;color:${GREEN}`;
  return `<a href="${escapeHtml(url)}" target="_blank" style="display:block;margin:0 0 12px;padding:13px 16px;border:2px solid ${GREEN};border-radius:10px;${look};font-size:17px;font-weight:bold;text-align:center;text-decoration:none">${escapeHtml(label)}</a>`;
}

function build({ subject, shop, title, lines, order, facts = [], after = [], buttons, unbranded = false }: Content) {
  const pay = paymentState(order);
  const links = buttons.filter((b): b is EmailButton => b !== null);
  const footer = unbranded ? `Ye email ${shop} par aapke order ke baare mein hai.` : `${APP_NAME} se bheja gaya`;

  const text = [
    shop,
    title,
    ...lines,
    [
      `Order #${order.code}`,
      ...order.items.map((i) => `${i.name}${i.unit ? ` (${i.unit})` : ""} x ${i.qty} = ${formatPaise(i.line_paise)}`),
      `Total: ${formatPaise(order.total_paise)}`,
      `Payment: ${pay.label}. ${pay.text}`,
    ].join("\n"),
    ...(facts.length ? [facts.map(([label, value]) => `${label}: ${value}`).join("\n")] : []),
    ...after,
    ...links.map((b) => `${b.label}: ${b.url}`),
    unbranded ? footer : `${footer}\n${SUPPORT_EMAIL}`,
  ].join("\n\n");

  const html =
    `<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>` +
    `<body style="margin:0;padding:0;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;-webkit-text-size-adjust:100%">` +
    // The grey line next to the subject in the inbox.
    `<div style="display:none;max-height:0;overflow:hidden">${escapeHtml(title)}</div>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#f3f4f6"><tr><td align="center" style="padding:16px 8px">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;background:#ffffff;border-radius:14px;overflow:hidden">` +
    `<tr><td style="padding:18px 20px;background:${GREEN}"><div style="font-size:22px;font-weight:bold;color:#ffffff;word-break:break-word">${unbranded ? escapeHtml(shop) : APP_NAME}</div>${unbranded ? "" : `<div style="margin-top:2px;font-size:14px;color:#dcfce7">${APP_TAGLINE}</div>`}</td></tr>` +
    `<tr><td style="padding:22px 20px 10px">` +
    (unbranded ? "" : `<div style="font-size:24px;line-height:1.3;font-weight:bold;color:#111827;word-break:break-word">${escapeHtml(shop)}</div>`) +
    `<div style="margin:4px 0 12px;font-size:18px;line-height:1.4;font-weight:bold;color:${GREEN}">${escapeHtml(title)}</div>` +
    lines.map(paragraph).join("") +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:4px 0 14px"><tr>` +
    `<td align="left" style="font-size:15px;font-weight:bold;color:#111827">Order #${escapeHtml(order.code)}</td>` +
    `<td align="right"><span style="display:inline-block;padding:5px 12px;border-radius:999px;${TONES[pay.tone]};font-size:14px;font-weight:bold">${escapeHtml(pay.label)}</span></td></tr></table>` +
    itemsTable(order) +
    (facts.length
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:0 0 16px;border:1px solid #e5e7eb;border-radius:8px">` +
        facts
          .map(
            ([label, value]) =>
              `<tr><td width="90" style="padding:8px 0 8px 14px;font-size:14px;color:#6b7280;vertical-align:top">${escapeHtml(label)}</td>` +
              `<td style="padding:8px 14px;font-size:15px;font-weight:bold;color:#111827;word-break:break-word">${escapeHtml(value)}</td></tr>`,
          )
          .join("") +
        `</table>`
      : "") +
    after.map(paragraph).join("") +
    links.map(buttonHtml).join("") +
    `</td></tr>` +
    `<tr><td align="center" style="padding:16px 20px;border-top:1px solid #e5e7eb;font-size:13px;line-height:1.6;color:#6b7280">${escapeHtml(footer)}${unbranded ? "" : `<br><a href="mailto:${SUPPORT_EMAIL}" style="color:${GREEN}">${SUPPORT_EMAIL}</a>`}</td></tr>` +
    `</table></td></tr></table></body></html>`;

  return { subject, text, html };
}

// `site`: the web app's address. The customer's pay button
// opens the order page there (QR, UPI button, UTR), because Gmail removes upi:// links.
export function orderEmail(kind: EmailKind, o: EmailOrder, site: string | null) {
  const shop = oneLine(o.business_name);
  const total = formatPaise(o.total_paise);
  const dashboard = site ? { label: "Dashboard mein order dekho", url: `${site}/dashboard/orders/${encodeURIComponent(o.order_id)}`, main: true } : null;
  const online = o.online_payment === "live";
  const canPay = (online || Boolean(upiLink(o))) && o.status !== "cancelled" && o.payment_status !== "paid" && o.payment_claim === "unpaid";
  const pay =
    canPay && site
      ? { label: `${online ? "UPI / Card" : "UPI"} se pay karo (${total})`, url: `${o.domain ? `https://${o.domain}/` : `${site}/s/${encodeURIComponent(o.slug)}`}?order=${encodeURIComponent(o.order_id)}`, main: true }
      : null;
  const chat = o.business_whatsapp
    ? {
        label: "WhatsApp par dukaan se baat karo",
        url: `https://wa.me/91${encodeURIComponent(o.business_whatsapp)}?text=${encodeURIComponent(`Namaste, mera order #${o.code} hai.`)}`,
        main: !pay,
      }
    : null;
  const upiHelp = !canPay
    ? []
    : online
      ? ["Neeche button se UPI ya card se pay karo. Paisa seedha dukaan ko jaata hai, aur payment turant confirm ho jaata hai."]
      : [`UPI ID: ${o.business_upi}\nPaisa seedha dukaan ko jaata hai. Pay karne ke baad order wale page par UTR / transaction ID daalo. Dukaan check karke payment confirm karegi.`];
  const base = { shop, order: o };
  const customer = { ...base, buttons: [pay, chat], unbranded: Boolean(o.white_label) };

  switch (kind) {
    case "order_placed_owner":
      return build({
        ...base,
        subject: `${shop}: naya order #${o.code} (${total})`,
        title: "Naya order aaya hai!",
        lines: ["Order dekho aur customer ko confirm karo."],
        facts: [
          ["Naam", o.customer_name],
          ["Mobile", `+91 ${formatPhone(o.customer_phone)}`],
          ["Address", o.customer_address ?? "nahi diya"],
        ],
        buttons: [dashboard],
      });
    case "payment_claimed":
      return build({
        ...base,
        subject: `${shop}: payment check karo, order #${o.code} (${total})`,
        title: "Payment check karo",
        lines: ["Customer kehta hai ki usne UPI se pay kar diya. Apne bank ya UPI app mein dekho ki paisa aaya ya nahi."],
        facts: [
          ["Amount", total],
          ["UTR", `aakhri 4 akshar: ${o.utr_last4 ?? "-"}`],
          ["Naam", o.customer_name],
        ],
        after: ["Paisa aa gaya ho to dashboard mein Verify dabao, nahi to Reject. Poora UTR wahin dikhega."],
        buttons: [dashboard],
      });
    case "payment_received_owner":
      return build({
        ...base,
        subject: `${shop}: payment aa gaya, order #${o.code}`,
        title: "Online payment aa gaya!",
        lines: ["Customer ne aapke Razorpay account mein pay kar diya. Order apne aap verified ho gaya."],
        facts: [
          ["Naam", o.customer_name],
          ["Mobile", `+91 ${formatPhone(o.customer_phone)}`],
        ],
        after: [
          "Razorpay ye paisa seedha aapke bank account mein bhejega.",
          ...(o.status === "cancelled" ? ["Dhyan do: ye order cancel ho chuka hai. Zaroorat ho to Razorpay se paisa wapas (refund) karo."] : []),
        ],
        buttons: [dashboard],
      });
    case "order_placed_customer":
      return build({
        ...customer,
        subject: `${shop}: aapka order #${o.code} mil gaya`,
        title: "Aapka order mil gaya!",
        lines: ["Dukaan jald confirm karegi."],
        after: upiHelp,
      });
    case "payment_verified":
      return build({
        ...customer,
        subject: `${shop}: payment mil gaya, order #${o.code} confirm hai`,
        title: "Payment mil gaya, order confirm hai",
        lines: [o.paid_online ? "Aapka online payment dukaan ko mil gaya. Dhanyavaad!" : "Dukaan ne aapka payment check kar liya. Dhanyavaad!"],
      });
    case "order_confirmed":
      return build({
        ...customer,
        subject: `${shop}: order #${o.code} confirm ho gaya`,
        title: "Aapka order confirm ho gaya",
        lines: ["Dukaan ne aapka order confirm kar diya."],
        after: upiHelp,
      });
    case "order_delivered":
      return build({
        ...customer,
        subject: `${shop}: order #${o.code} deliver ho gaya`,
        title: "Aapka order deliver ho gaya",
        lines: ["Dhanyavaad! Phir se order karna."],
      });
    case "order_cancelled":
      return build({
        ...customer,
        subject: `${shop}: order #${o.code} cancel ho gaya`,
        title: "Aapka order cancel ho gaya hai",
        lines: ["Koi sawal ho to dukaan se baat karo."],
      });
  }
}
