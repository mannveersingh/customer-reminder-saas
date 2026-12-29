import type { Business, BusinessType } from "./business";
import { daysBetween, formatDay } from "./dates";
import { formatPaise } from "./money";
import { shopLink } from "./shopLink";
import { renderTemplate, templateText, type TemplateId, type Values } from "./templates";

export type DueKind = "reorder" | "service" | "amc" | "payment" | "custom";

const SHOP: BusinessType[] = ["shop", "both"];
const SERVICE: BusinessType[] = ["service", "both"];
const ALL: BusinessType[] = ["shop", "service", "both"];

// What each kind is called, and how the "title" box is labelled. The title goes
// into the message, e.g. "Aapka {Atta 5 kg} khatam hone wala hoga".
export const DUE_KINDS: Record<DueKind, { label: string; titleLabel: string; example: string; types: BusinessType[] }> = {
  reorder: { label: "Reorder", titleLabel: "Item", example: "Atta 5 kg", types: SHOP },
  service: { label: "Service", titleLabel: "Machine", example: "AC", types: SERVICE },
  amc: { label: "AMC expiry", titleLabel: "Machine", example: "RO", types: SERVICE },
  payment: { label: "Payment", titleLabel: "What for", example: "Udhaar", types: ALL },
  custom: { label: "Other", titleLabel: "What to remind", example: "Gas cylinder booking", types: ALL },
};

// What a message needs to know about the shop.
export type Sender = Pick<Business, "name" | "slug" | "upi_id" | "message_templates"> & Partial<Pick<Business, "own_domain" | "plan" | "plan_expires_at">>;

export type ReminderInput = {
  kind: DueKind;
  title: string;
  dueDate: string;
  // For AMC: the day the AMC ends. A machine's reminder comes 15 days before that.
  amcEndsOn?: string | null;
  lastOn?: string | null; // last bought, or last service
  amountPaise: number | null;
  customerName: string;
  shop: Sender;
  today: string;
};

// Always there and not editable: customers must be able to say no.
export const STOP = "(Reminder band karne ke liye STOP likhein)";

export function daysLeft(day: string, today: string): string {
  const days = daysBetween(today, day);
  if (days === 0) return "aaj";
  if (days === 1) return "kal";
  return days > 0 ? `${days} din baaki` : `${-days} din pehle`;
}

// The Hinglish WhatsApp text for a reminder. The owner sends it from their own WhatsApp.
export function reminderMessage(r: ReminderInput): string {
  const day = (r.kind === "amc" && r.amcEndsOn) || r.dueDate;
  const values: Values = {
    customer: r.customerName,
    shop: r.shop.name,
    item: r.title,
    last_date: r.lastOn && formatDay(r.lastOn, r.today),
    due_date: formatDay(day, r.today),
    days_left: daysLeft(day, r.today),
    amount: r.amountPaise ? formatPaise(r.amountPaise) : null,
    upi: r.shop.upi_id,
    link: shopLink(r.shop),
  };
  const text =
    r.kind === "custom"
      ? "Namaste {customer} ji, {shop} se.\n\nYaad dila rahe hain: {item} ({due_date}).\n[Hamara page: {link}]\nDhanyavaad! 🙏"
      : templateText(r.kind, r.shop.message_templates);
  return `${renderTemplate(text, values)}\n\n${STOP}`;
}

// For someone who has not ordered for a while. A reminder too: never for customers who said STOP.
export function comeBackMessage(customerName: string, lastOn: string, shop: Sender, today: string): string {
  const text = renderTemplate(templateText("back", shop.message_templates), {
    customer: customerName,
    shop: shop.name,
    last_date: formatDay(lastOn, today),
    link: shopLink(shop),
  });
  return `${text}\n\n${STOP}`;
}

type OrderForMessage = {
  id: string;
  created_at: string;
  customer_name: string;
  total_paise: number;
  items: { name: string; qty: number }[];
};

// Messages about one order: received, payment still to come, payment received.
export function orderNote(id: Extract<TemplateId, "order" | "payment" | "paid">, o: OrderForMessage, amountPaise: number, shop: Sender, today: string): string {
  const code = o.id.slice(0, 6).toUpperCase();
  const names = o.items.slice(0, 8).map((i) => `${i.name} x ${i.qty}`);
  const more = o.items.length - names.length;
  const text = renderTemplate(templateText(id, shop.message_templates), {
    customer: o.customer_name,
    shop: shop.name,
    order: code,
    item: id === "payment" ? `order #${code}` : names.join(", ") + (more > 0 ? ` aur ${more} aur` : ""),
    amount: amountPaise > 0 ? formatPaise(amountPaise) : null,
    last_date: formatDay(new Date(new Date(o.created_at).getTime() + 330 * 60_000).toISOString().slice(0, 10), today),
    upi: shop.upi_id,
    link: shopLink(shop),
  });
  return id === "payment" ? `${text}\n\n${STOP}` : text;
}

// Opens WhatsApp with the message filled in. Nothing is sent until the owner taps send.
export function whatsappLink(phone: string, message: string): string {
  return `https://wa.me/91${phone}?text=${encodeURIComponent(message)}`;
}

// WhatsApp's own "choose a chat" screen, for sharing the shop's link.
export const whatsappShare = (message: string) => `https://wa.me/?text=${encodeURIComponent(message)}`;
