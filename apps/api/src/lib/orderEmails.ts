import { APP_NAME } from "../config";
import { formatPaise, formatPhone, type PlacedOrder } from "./orderText";
import { oneLine } from "./text";

// The order emails, in simple Hinglish: a plain text version and the same in simple HTML.

export type EmailKind =
  | "order_placed_owner"
  | "order_placed_customer"
  | "payment_claimed"
  | "payment_verified"
  | "order_confirmed"
  | "order_delivered"
  | "order_cancelled";

// order_for_email() in supabase/migrations/0008_email_notifications.sql
export type EmailOrder = PlacedOrder & {
  status: "new" | "confirmed" | "delivered" | "cancelled";
  payment_status: "pending" | "partial" | "paid";
  payment_claim: "unpaid" | "payment_claimed" | "verified" | "rejected";
  utr_last4: string | null;
  customer_email: string | null;
  owner_email: string | null;
};

export const goesToOwner = (kind: EmailKind) => kind === "order_placed_owner" || kind === "payment_claimed";

function paymentText(o: EmailOrder) {
  if (o.payment_claim === "verified" || o.payment_status === "paid") return "Paid";
  if (o.payment_claim === "payment_claimed") return "Customer ne UTR bheja hai, dukaan check karegi";
  return o.payment_status === "partial" ? "Part paid" : "Unpaid (abhi payment nahi hua)";
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// `lines`: paragraphs. A paragraph may hold several lines. `button`: one link.
function build(subject: string, lines: (string | null)[], button?: { label: string; url: string }) {
  const parts = lines.filter((l): l is string => l !== null);
  const footer = `${APP_NAME} se bheja gaya. Ye automatic email hai.`;
  return {
    subject,
    text: [...parts, ...(button ? [`${button.label}: ${button.url}`] : []), footer].join("\n\n"),
    html:
      `<!doctype html><html><body style="margin:0;padding:16px;font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#111827">` +
      parts.map((p) => `<p style="margin:0 0 16px">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`).join("") +
      (button
        ? `<p style="margin:0 0 16px"><a href="${escapeHtml(button.url)}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#15803d;color:#ffffff;text-decoration:none;font-weight:bold">${escapeHtml(button.label)}</a></p>`
        : "") +
      `<p style="margin:24px 0 0;font-size:13px;color:#6b7280">${escapeHtml(footer)}</p></body></html>`,
  };
}

// `site`: the web app's address, for the dashboard link in the owner's emails.
export function orderEmail(kind: EmailKind, o: EmailOrder, site: string | null) {
  const shop = oneLine(o.business_name);
  const total = formatPaise(o.total_paise);
  const items = [
    ...o.items.map((i) => `${i.name}${i.unit ? ` (${i.unit})` : ""} x ${i.qty} = ${formatPaise(i.line_paise)}`),
    `Total: ${total}`,
  ].join("\n");
  const button = site ? { label: "Order dekho", url: `${site}/dashboard/orders/${o.order_id}` } : undefined;
  const contact = o.business_whatsapp ? `Koi sawal ho to ${shop} ko WhatsApp karo: +91 ${formatPhone(o.business_whatsapp)}` : null;

  switch (kind) {
    case "order_placed_owner":
      return build(
        `${shop}: naya order #${o.code} (${total})`,
        [
          `Naya order aaya hai: #${o.code}`,
          items,
          [`Naam: ${o.customer_name}`, `Mobile: +91 ${formatPhone(o.customer_phone)}`, `Address: ${o.customer_address ?? "nahi diya"}`].join("\n"),
          `Payment: ${paymentText(o)}`,
        ],
        button,
      );
    case "payment_claimed":
      return build(
        `${shop}: payment check karo, order #${o.code} (${total})`,
        [
          `Payment check karo: order #${o.code}`,
          `Customer kehta hai ki usne UPI se pay kar diya.\nAmount: ${total}\nUTR ke aakhri 4 akshar: ${o.utr_last4 ?? "-"}`,
          "Apne bank ya UPI app mein dekho ki paisa aaya ya nahi. Phir dashboard mein Verify ya Reject dabao. Poora UTR wahin dikhega.",
        ],
        button,
      );
    case "order_placed_customer":
      return build(`${shop}: aapka order #${o.code} mil gaya`, [
        `${shop} ko aapka order mil gaya. Dukaan jald confirm karegi.`,
        `Order #${o.code}\n${items}`,
        `Payment: ${paymentText(o)}`,
        o.business_upi && o.payment_status !== "paid" && o.payment_claim === "unpaid"
          ? `UPI se pay karna ho to ${total} is UPI ID par bhejo: ${o.business_upi}\nPhir order wale page par UTR / transaction ID daalo. Dukaan check karke payment confirm karegi.`
          : null,
        contact,
      ]);
    case "payment_verified":
      return build(`${shop}: payment mil gaya, order #${o.code} confirm hai`, [
        "Payment mil gaya, order confirm hai.",
        `Order #${o.code}\n${items}`,
        contact,
      ]);
    case "order_confirmed":
      return build(`${shop}: order #${o.code} confirm ho gaya`, [`${shop} ne aapka order confirm kar diya.`, `Order #${o.code}\n${items}`, `Payment: ${paymentText(o)}`, contact]);
    case "order_delivered":
      return build(`${shop}: order #${o.code} deliver ho gaya`, [`Aapka order deliver ho gaya. Dhanyavaad!`, `Order #${o.code}\n${items}`, `Payment: ${paymentText(o)}`, contact]);
    case "order_cancelled":
      return build(`${shop}: order #${o.code} cancel ho gaya`, [`Aapka order cancel ho gaya hai.`, `Order #${o.code}\n${items}`, contact]);
  }
}
