import type { BusinessType } from "./business";
import { formatDay } from "./dates";
import { formatPaise } from "./money";
import { oneLine } from "./text";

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

export type ReminderInput = {
  kind: DueKind;
  title: string;
  dueDate: string;
  // For AMC: the day the AMC ends. A machine's reminder comes 15 days before that.
  amcEndsOn?: string | null;
  amountPaise: number | null;
  customerName: string;
  businessName: string;
  upiId: string | null;
  today: string;
};

const STOP = "(Reminder band karne ke liye STOP likhein)";

// The Hinglish WhatsApp text for a reminder. The owner sends it from their own WhatsApp.
// Names and titles go in on one line, so text saved from a public order can't add lines
// or turn the message around.
export function reminderMessage(input: ReminderInput): string {
  const r = {
    ...input,
    customerName: oneLine(input.customerName),
    businessName: oneLine(input.businessName),
    title: oneLine(input.title),
  };
  const hello = `Namaste ${r.customerName} ji, ${r.businessName} se.`;
  switch (r.kind) {
    case "reorder":
      return `${hello} Aapka ${r.title} khatam hone wala hoga. Bhej dun? Reply karke bata dijiye. ${STOP}`;
    case "service":
      return `${hello} Aapke ${r.title} ki service due hai. Kis din technician bhejun? ${STOP}`;
    case "amc": {
      const endsOn = r.amcEndsOn ?? r.dueDate;
      const when = formatDay(endsOn, r.today);
      const ends = endsOn < r.today ? `${when} ko khatam ho gaya hai` : `${when} ko khatam ho raha hai`;
      return `${hello} Aapke ${r.title} ka AMC ${ends}. Renew karwana hai? Reply karke bata dijiye. ${STOP}`;
    }
    case "payment": {
      const amount = r.amountPaise ? ` ${formatPaise(r.amountPaise)} ka` : "";
      const how = r.upiId ? ` UPI (${r.upiId}) ya cash se` : "";
      return `${hello} Aapka${amount} payment baaki hai. Jab suvidha ho,${how} de dijiye. Dhanyavaad! ${STOP}`;
    }
    case "custom":
      return `${hello} Yaad dila rahe hain: ${r.title}. ${STOP}`;
  }
}

// Opens WhatsApp with the message filled in. Nothing is sent until the owner taps send.
export function whatsappLink(phone: string, message: string): string {
  return `https://wa.me/91${phone}?text=${encodeURIComponent(message)}`;
}
