import { z } from "zod";
import { isValidDay, todayIST } from "./dates";
import { parseRupees } from "./money";
import { oneLine, PERSON_NAME } from "./text";

// Our CSP blocks eval(). Without this, Zod probes for it and the browser logs a CSP violation.
z.config({ jitless: true });

// Same list as businesses_slug_check in supabase/migrations/0007_security_fixes.sql.
// Change both together. The second line: payment apps and words used in payment scams.
export const RESERVED_SLUGS = [
  "admin", "api", "app", "assets", "auth", "dashboard", "health", "help", "home", "login",
  "logout", "public", "settings", "shop", "signup", "static", "support", "www",
  "upi", "paytm", "phonepe", "gpay", "googlepay", "bhim", "npci", "kyc", "official", "verify",
  "refund", "customer-care", "helpline", "payment", "payments",
];

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address"));

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(72, "Password can be at most 72 characters");

const passwordsMatch = {
  path: ["confirm"],
  message: "Passwords do not match",
};

export const signupSchema = z
  .object({ email: emailSchema, password: passwordSchema, confirm: z.string() })
  .refine((d) => d.password === d.confirm, passwordsMatch);

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password"),
});

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const newPasswordSchema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((d) => d.password === d.confirm, passwordsMatch);

// Accepts "+91 98765 43210", "098765-43210" and similar, and returns the 10 digits.
export function normalizeMobile(input: string): string {
  const n = input.replace(/[\s().-]/g, "");
  if (n.startsWith("+91")) return n.slice(3);
  if (n.length === 12 && n.startsWith("91")) return n.slice(2);
  if (n.length === 11 && n.startsWith("0")) return n.slice(1);
  return n;
}

export const mobileSchema = z
  .string()
  .transform(normalizeMobile)
  .pipe(z.string().regex(/^[6-9]\d{9}$/, "Enter a 10-digit mobile number starting with 6, 7, 8 or 9"));

// "9876543210" -> "98765 43210"
export function formatPhone(phone: string): string {
  return phone.length === 10 ? `${phone.slice(0, 5)} ${phone.slice(5)}` : phone;
}

export const slugSchema = z
  .string()
  .min(3, "Link must be at least 3 characters")
  .max(50, "Link can be at most 50 characters")
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use only small letters, numbers and single hyphens (-)")
  .refine((s) => !RESERVED_SLUGS.includes(s), "This word is reserved. Please choose another link.");

// "Sharma Kirana Store!" -> "sharma-kirana-store"
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/, "");
}

// Live clean-up while typing a link: small letters, spaces become hyphens.
export function cleanSlugInput(text: string): string {
  return text.toLowerCase().replace(/\s+/g, "-");
}

// Empty means "no UPI ID".
export const upiSchema = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .pipe(
    z
      .string()
      .max(100, "UPI ID is too long")
      .regex(/^[A-Za-z0-9._-]+@[A-Za-z][A-Za-z0-9.-]*$/, "Enter a valid UPI ID, like yourname@okhdfcbank")
      .nullable(),
  );

export const businessTypeSchema = z.enum(["shop", "service", "both"]);

export const businessDetailsSchema = z.object({
  name: z.string().trim().min(1, "Enter your business name").max(100, "Name is too long"),
  type: businessTypeSchema,
  city: z.string().trim().min(1, "Enter your city").max(100, "City name is too long"),
  whatsapp_number: mobileSchema,
  upi_id: upiSchema,
});

export const newBusinessSchema = businessDetailsSchema.extend({ slug: slugSchema });

// Empty text means "nothing" (null in the database).
function optionalText(max: number, message: string) {
  return z
    .string()
    .trim()
    .max(max, message)
    .transform((v) => (v === "" ? null : v));
}

const customerName = z.string().trim().min(1, "Enter the customer's name").max(100, "Name is too long");
const customerAddress = optionalText(500, "Address is too long (max 500 letters)");

export const customerSchema = z.object({
  name: customerName,
  phone: mobileSchema,
  address: customerAddress,
  notes: optionalText(1000, "Notes are too long (max 1000 letters)"),
  opt_out_reminders: z.boolean(),
});

// One row of a CSV import.
export const importRowSchema = z.object({ name: customerName, phone: mobileSchema, address: customerAddress });

const amountMessage = "Enter an amount, like 250 or 250.50";

export const amountSchema = z.string().transform((value, ctx) => {
  const paise = parseRupees(value);
  if (!paise) {
    ctx.addIssue({ code: "custom", message: amountMessage });
    return z.NEVER;
  }
  return paise;
});

const optionalAmountSchema = z.string().transform((value, ctx) => {
  if (value.trim() === "") return null;
  const paise = parseRupees(value);
  if (!paise) {
    ctx.addIssue({ code: "custom", message: amountMessage });
    return z.NEVER;
  }
  return paise;
});

const daySchema = z.string().refine(isValidDay, "Choose a date");

export const dueSchema = z.object({
  customer_id: z.string().min(1, "Choose a customer"),
  kind: z.enum(["reorder", "service", "amc", "payment", "custom"], "Choose a type"),
  title: z.string().trim().min(1, "Write what this is for").max(200, "Too long (max 200 letters)"),
  due_date: daySchema,
  amount_paise: optionalAmountSchema, // used for payment dues only
});

function wholeNumber(min: number, max: number, message: string, empty: number | null) {
  return z
    .string()
    .trim()
    .transform((value, ctx) => {
      if (value === "") return empty;
      const n = Number(value);
      if (!/^-?\d+$/.test(value) || n < min || n > max) {
        ctx.addIssue({ code: "custom", message });
        return z.NEVER;
      }
      return n;
    });
}

export const productSchema = z.object({
  name: z.string().trim().min(1, "Enter the product name").max(100, "Name is too long (max 100 letters)"),
  price_paise: amountSchema,
  unit: optionalText(20, "Unit is too long (max 20 letters)"),
  reorder_days: wholeNumber(1, 365, "Enter days from 1 to 365, or leave it empty", null),
  is_available: z.boolean(),
  sort_order: wholeNumber(0, 9999, "Enter a number from 0 to 9999", 0),
});

// Empty means "no date".
const optionalDay = z.string().transform((value, ctx) => {
  if (value === "") return null;
  if (!isValidDay(value)) {
    ctx.addIssue({ code: "custom", message: "Choose a date" });
    return z.NEVER;
  }
  return value;
});

const pastDay = optionalDay.refine((v) => v === null || v <= todayIST(), "This date can't be in the future");

export const assetSchema = z
  .object({
    type: z.string().trim().min(1, "Choose the machine").max(50, "Too long (max 50 letters)"),
    brand: optionalText(100, "Brand is too long (max 100 letters)"),
    model: optionalText(100, "Model is too long (max 100 letters)"),
    installed_on: pastDay,
    last_service_on: pastDay,
    service_interval_days: wholeNumber(1, 3650, "Enter days from 1 to 3650, or leave it empty", null),
    amc_expires_on: optionalDay,
  })
  .refine((a) => !a.installed_on || !a.last_service_on || a.last_service_on >= a.installed_on, {
    path: ["last_service_on"],
    message: "Last service can't be before the machine was installed",
  });

// Empty means no charge (₹0).
const jobAmountSchema = z.string().transform((value, ctx) => {
  if (value.trim() === "") return 0;
  const paise = parseRupees(value);
  if (paise === null) {
    ctx.addIssue({ code: "custom", message: amountMessage });
    return z.NEVER;
  }
  return paise;
});

export const jobSchema = z.object({
  customer_id: z.string().min(1, "Choose a customer"),
  asset_id: z.string().transform((v) => (v === "" ? null : v)),
  title: z.string().trim().min(1, "Write what the job is").max(200, "Too long (max 200 letters)"),
  scheduled_on: daySchema,
  amount_paise: jobAmountSchema,
  note: optionalText(500, "Note is too long (max 500 letters)"),
});

// UPI apps show it as "UTR", "UPI Ref No." or "Transaction ID": 12 digits. The database
// takes only that form, so one payment can't be sent twice written another way.
export const utrSchema = z
  .string()
  .transform((v) => v.replace(/\s+/g, ""))
  .pipe(z.string().regex(/^\d{12}$/, "Enter the 12-digit UTR / UPI Ref No. from your UPI app"));

// The UTR a customer sends for a shop order. Some banks show longer ones with letters. The
// Worker and the database (0008) check the same.
export const orderUtrSchema = z
  .string()
  .transform((v) => v.replace(/\s+/g, "").toUpperCase())
  .pipe(z.string().regex(/^(?=.*\d)[A-Z0-9]{12,22}$/, "Sahi UTR daalo: 12 se 22 number ya letter, UPI app mein payment ki details mein milega"));

export const cancelReasonSchema = z
  .string()
  .trim()
  .min(1, "Write why the job is cancelled")
  .max(200, "Too long (max 200 letters)");

// The public order form (the Worker checks it again, with the same rules). The name goes
// into the shop's WhatsApp messages, so it is a name only: no links, no extra lines.
export const orderCustomerSchema = z.object({
  name: z
    .string()
    .transform(oneLine)
    .pipe(
      z
        .string()
        .min(1, "Enter your name")
        .max(100, "Name is too long")
        .regex(PERSON_NAME, "Use only letters, numbers, spaces and . , ' - ( )"),
    ),
  phone: mobileSchema,
  address: z.string().transform(oneLine).pipe(z.string().max(500, "Address is too long (max 500 letters)")),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, "Email is too long")
    .refine((v) => v === "" || z.email().safeParse(v).success, "Sahi email daalo, ya khali chhod do")
    .optional(),
});

export const paymentSchema = z
  .object({
    customer_id: z.string().min(1, "Choose a customer"),
    amount_paise: amountSchema,
    method: z.enum(["cash", "upi", "other"], "Choose how they paid"),
    paid_on: daySchema,
    note: optionalText(500, "Note is too long (max 500 letters)"),
  })
  .refine((p) => p.paid_on <= todayIST(), { path: ["paid_on"], message: "The date can't be in the future" });

export type FieldErrors = Record<string, string>;

// First message for each field, e.g. { email: "Enter a valid email address" }.
export function fieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    out[key] ??= issue.message;
  }
  return out;
}
