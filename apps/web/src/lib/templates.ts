import { z } from "zod";
import { oneLine } from "./text";

// The WhatsApp messages that a shop can change in Settings.
//   {item}       is replaced by the real value.
//   [ ... ]      is left out as a whole when a value inside it is not known. So "[ {last_date}
//                ko liya tha,]" never becomes " ko liya tha,".
// Every message is made here, so no "{item}" or "undefined" can reach a customer.

export type TemplateId = "reorder" | "service" | "amc" | "payment" | "order" | "paid" | "back";

export const VARIABLES = {
  customer: "Customer ka naam",
  shop: "Aapki dukaan ka naam",
  item: "Saaman ya machine",
  last_date: "Pichli kharid / service ki date",
  due_date: "Due date",
  days_left: "Kitne din baaki, jaise “3 din baaki”",
  amount: "Rakam, jaise ₹250",
  order: "Order number",
  upi: "Aapki UPI ID",
  link: "Aapki dukaan ka link",
} as const;
export type Variable = keyof typeof VARIABLES;
export type Values = Partial<Record<Variable, string | null>>;

type Info = { label: string; hint: string; variables: Variable[]; text: string };

const HELLO = "Namaste {customer} ji, {shop} se.";
const BYE = "Dhanyavaad! 🙏";

export const TEMPLATES: Record<TemplateId, Info> = {
  reorder: {
    label: "Dobara order ka reminder",
    hint: "Jab customer ka saaman khatam hone wala ho.",
    variables: ["customer", "shop", "item", "last_date", "due_date", "days_left", "link"],
    text: `${HELLO}\n\nAapka {item}[ {last_date} ko liya tha,] ab khatam hone wala hoga.\n[Dobara order karne ke liye: {link}]\n\nYa isi message par reply kar dijiye, hum bhej denge.\n${BYE}`,
  },
  service: {
    label: "Service due ka reminder",
    hint: "Jab machine ki service ka time ho.",
    variables: ["customer", "shop", "item", "last_date", "due_date", "days_left", "link"],
    text: `${HELLO}\n\nAapke {item} ki service due hai[: {due_date} ({days_left})].[ Pichli service {last_date} ko hui thi.]\nKis din technician bhejein? Reply karke bata dijiye.\n[Hamara page: {link}]\n${BYE}`,
  },
  amc: {
    label: "AMC khatam hone ka reminder",
    hint: "Jab AMC renew karne ka time ho.",
    variables: ["customer", "shop", "item", "last_date", "due_date", "days_left", "link"],
    text: `${HELLO}\n\nAapke {item} ke AMC ki aakhri date {due_date} hai[ ({days_left})].[ Pichli service {last_date} ko hui thi.]\nRenew karwana ho to reply karke bata dijiye.\n[Hamara page: {link}]\n${BYE}`,
  },
  payment: {
    label: "Payment ka reminder",
    hint: "Jab udhaar ya order ka paisa baaki ho.",
    variables: ["customer", "shop", "item", "amount", "due_date", "days_left", "upi", "link"],
    text: `${HELLO}\n\nAapka[ {amount} ka] payment baaki hai[ ({item})]. Jab suvidha ho, de dijiye.\n[UPI ID: {upi}]\n[Hamari dukaan: {link}]\n${BYE}`,
  },
  order: {
    label: "Order confirm",
    hint: "Naya order aane par customer ko bhejo.",
    variables: ["customer", "shop", "order", "item", "amount", "last_date", "upi", "link"],
    text: `${HELLO}\n\nAapka order[ #{order}] mil gaya hai.\n[Saaman: {item}]\n[Total: {amount}]\n\nHum jald taiyaar karke batayenge.\n[Phir order karne ke liye: {link}]\n${BYE}`,
  },
  paid: {
    label: "Payment mil gaya, thank you",
    hint: "Payment milne ke baad bhejo.",
    variables: ["customer", "shop", "order", "item", "amount", "link"],
    text: `${HELLO}\n\nAapka[ {amount} ka] payment mil gaya hai[ (order #{order})]. Bahut dhanyavaad!\n[Phir order karne ke liye: {link}]\nAapka din shubh ho 🙏`,
  },
  back: {
    label: "Wapas bulao",
    hint: "Jab customer kaafi din se nahi aaya ho.",
    variables: ["customer", "shop", "last_date", "link"],
    text: `${HELLO}\n\nAap kaafi din se nahi aaye, humne socha haal-chaal pooch lein.[ Pichli baar aap {last_date} ko aaye the.]\nKuch chahiye ho to isi message par reply kar dijiye.\n[Ya yahan se order karein: {link}]\n${BYE}`,
  },
};

export const TEMPLATE_IDS = Object.keys(TEMPLATES) as TemplateId[];
export type SavedTemplates = Partial<Record<TemplateId, string>>;

// What a value becomes when it is not known and is used outside [ ].
const FALLBACK: Partial<Record<Variable, string>> = { customer: "Customer", shop: "aapki dukaan", item: "saaman" };

const VARIABLE = /\{([a-z_]*)\}/gi;

export function renderTemplate(text: string, values: Values): string {
  // Values go in on one line: a name saved from a public order can't add lines of its own.
  const value = (name: string) => oneLine(String(values[name as Variable] ?? ""));
  return (
    text
      .replace(/\[([^[\]]*)\]/g, (_, part: string) => ([...part.matchAll(VARIABLE)].every(([, name]) => value(name)) ? part : ""))
      // One pass: a value that looks like "{upi}" itself is not replaced again.
      .replace(VARIABLE, (_, name: string) => value(name) || FALLBACK[name as Variable] || "")
      .split("\n")
      .map((line) => line.replace(/ {2,}/g, " ").trim())
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  );
}

const MAX = 700;

// For the editor. The messages say what to fix, in the shop's own words.
export const templateSchema = (id: TemplateId) =>
  z
    .string()
    .trim()
    .min(1, "Message khaali hai.")
    .max(MAX, `Message bahut lamba hai (${MAX} akshar tak).`)
    .superRefine((text, ctx) => {
      const stop = (message: string) => ctx.addIssue({ code: "custom", message });
      const known = TEMPLATES[id].variables as string[];
      const unknown = [...text.matchAll(VARIABLE)].map((m) => m[1]).find((name) => !known.includes(name));
      if (unknown !== undefined) return stop(`{${unknown}} yahan kaam nahi karta. Neeche diye button se jaankari jodo.`);
      if (/[{}]/.test(text.replace(VARIABLE, ""))) return stop("Koi { ya } adhoora reh gaya hai.");
      if (/[[\]]/.test(text.replace(/\[[^[\]]*\]/g, ""))) return stop("Koi [ ya ] adhoora reh gaya hai.");
      for (const name of ["customer", "shop"]) {
        if (!text.includes(`{${name}}`)) return stop(`{${name}} zaroori hai, taaki customer ko pata chale ${name === "shop" ? "kaun likh raha hai" : "message uske liye hai"}.`);
      }
    });

// The shop's own text if it has a good one, else ours. A saved text is checked again here.
export function templateText(id: TemplateId, saved: SavedTemplates | null | undefined): string {
  const own = saved?.[id];
  return typeof own === "string" && templateSchema(id).safeParse(own).success ? own : TEMPLATES[id].text;
}

// For the preview in Settings.
export const EXAMPLE: Record<Variable, string> = {
  customer: "Ramesh",
  shop: "Sharma Kirana",
  item: "Atta 5 kg",
  last_date: "28 Nov",
  due_date: "31 Dec",
  days_left: "3 din baaki",
  amount: "₹250",
  order: "3F9A2C",
  upi: "sharma@okhdfcbank",
  link: "https://linkifykart.com/s/sharma-kirana",
};
