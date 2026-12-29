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

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email("Sahi email daalo"));

export const passwordSchema = z
  .string()
  .min(8, "Password kam se kam 8 akshar ka rakho")
  .max(72, "Password 72 akshar tak rakho");

const passwordsMatch = {
  path: ["confirm"],
  message: "Dono password alag hain",
};

export const signupSchema = z
  .object({ email: emailSchema, password: passwordSchema, confirm: z.string() })
  .refine((d) => d.password === d.confirm, passwordsMatch);

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password daalo"),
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
  .pipe(z.string().regex(/^[6-9]\d{9}$/, "10 number ka mobile daalo, jo 6, 7, 8 ya 9 se shuru ho"));

// "9876543210" -> "98765 43210"
export function formatPhone(phone: string): string {
  return phone.length === 10 ? `${phone.slice(0, 5)} ${phone.slice(5)}` : phone;
}

export const slugSchema = z
  .string()
  .min(3, "Link kam se kam 3 akshar ka ho")
  .max(50, "Link 50 akshar tak ho")
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Sirf chhote English letters, number aur ek (-) likho")
  .refine((s) => !RESERVED_SLUGS.includes(s), "Ye link nahi le sakte. Koi aur likho.");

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
      .max(100, "UPI ID bahut lambi hai")
      .regex(/^[A-Za-z0-9._-]+@[A-Za-z][A-Za-z0-9.-]*$/, "Sahi UPI ID daalo, jaise naam@okhdfcbank")
      .nullable(),
  );

export const businessTypeSchema = z.enum(["shop", "service", "both"]);

export const businessDetailsSchema = z.object({
  name: z.string().trim().min(1, "Business ka naam daalo").max(100, "Naam bahut lamba hai"),
  type: businessTypeSchema,
  city: z.string().trim().min(1, "City daalo").max(100, "City ka naam bahut lamba hai"),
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

// The shop's public profile (Settings > Dukaan ki profile). Times are "HH:MM".
const time = z
  .string()
  .regex(/^(([01]\d|2[0-3]):[0-5]\d(:\d\d)?)?$/, "Time sahi se chuno")
  .transform((v) => (v === "" ? null : v.slice(0, 5)));

export const shopProfileSchema = z
  .object({
    category: optionalText(60, "60 akshar tak likho").transform((v) => v && oneLine(v)),
    address: optionalText(200, "200 akshar tak likho").transform((v) => v && oneLine(v)),
    opens_at: time,
    closes_at: time,
    weekly_off: z.string().transform((v) => (/^[0-6]$/.test(v) ? Number(v) : null)),
    list_in_search: z.boolean(),
  })
  .refine((p) => (p.opens_at === null) === (p.closes_at === null), { path: ["closes_at"], message: "Khulne aur band hone ka time dono daalo" })
  .refine((p) => p.opens_at === null || p.opens_at !== p.closes_at, { path: ["closes_at"], message: "Dono time alag hone chahiye" });

const customerName = z.string().trim().min(1, "Customer ka naam daalo").max(100, "Naam bahut lamba hai");
const customerAddress = optionalText(500, "Pata 500 akshar tak likho");

export const customerSchema = z.object({
  name: customerName,
  phone: mobileSchema,
  address: customerAddress,
  notes: optionalText(1000, "Notes 1000 akshar tak likho"),
  opt_out_reminders: z.boolean(),
});

// One row of a CSV import.
export const importRowSchema = z.object({ name: customerName, phone: mobileSchema, address: customerAddress });

const amountMessage = "Amount daalo, jaise 250 ya 250.50";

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

const daySchema = z.string().refine(isValidDay, "Date chuno");

export const dueSchema = z.object({
  customer_id: z.string().min(1, "Customer chuno"),
  kind: z.enum(["reorder", "service", "amc", "payment", "custom"], "Kis cheez ka reminder hai, chuno"),
  title: z.string().trim().min(1, "Kis cheez ke liye hai, likho").max(200, "200 akshar tak likho"),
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
  name: z.string().trim().min(1, "Product ka naam daalo").max(100, "Naam 100 akshar tak likho"),
  price_paise: amountSchema,
  unit: optionalText(20, "Unit 20 akshar tak likho"),
  reorder_days: wholeNumber(1, 365, "1 se 365 din daalo, ya khali chhodo", null),
  is_available: z.boolean(),
  sort_order: wholeNumber(0, 9999, "0 se 9999 tak number daalo", 0),
});

// Empty means "no date".
const optionalDay = z.string().transform((value, ctx) => {
  if (value === "") return null;
  if (!isValidDay(value)) {
    ctx.addIssue({ code: "custom", message: "Date chuno" });
    return z.NEVER;
  }
  return value;
});

const pastDay = optionalDay.refine((v) => v === null || v <= todayIST(), "Aage ki date nahi chalegi");

export const assetSchema = z
  .object({
    type: z.string().trim().min(1, "Machine chuno").max(50, "50 akshar tak likho"),
    brand: optionalText(100, "Brand 100 akshar tak likho"),
    model: optionalText(100, "Model 100 akshar tak likho"),
    installed_on: pastDay,
    last_service_on: pastDay,
    service_interval_days: wholeNumber(1, 3650, "1 se 3650 din daalo, ya khali chhodo", null),
    amc_expires_on: optionalDay,
  })
  .refine((a) => !a.installed_on || !a.last_service_on || a.last_service_on >= a.installed_on, {
    path: ["last_service_on"],
    message: "Last service, machine lagne se pehle ki nahi ho sakti",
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
  customer_id: z.string().min(1, "Customer chuno"),
  asset_id: z.string().transform((v) => (v === "" ? null : v)),
  title: z.string().trim().min(1, "Kya kaam hai, likho").max(200, "200 akshar tak likho"),
  scheduled_on: daySchema,
  amount_paise: jobAmountSchema,
  note: optionalText(500, "Note 500 akshar tak likho"),
});

// UPI apps show it as "UTR", "UPI Ref No." or "Transaction ID": 12 digits. The database
// takes only that form, so one payment can't be sent twice written another way.
export const utrSchema = z
  .string()
  .transform((v) => v.replace(/\s+/g, ""))
  .pipe(z.string().regex(/^\d{12}$/, "UPI app se 12 number ka UTR / UPI Ref No. daalo"));

// The UTR a customer sends for a shop order. Some banks show longer ones with letters. The
// Worker and the database (0008) check the same.
export const orderUtrSchema = z
  .string()
  .transform((v) => v.replace(/\s+/g, "").toUpperCase())
  .pipe(z.string().regex(/^(?=.*\d)[A-Z0-9]{12,22}$/, "Sahi UTR daalo: 12 se 22 number ya letter, UPI app mein payment ki details mein milega"));

export const cancelReasonSchema = z
  .string()
  .trim()
  .min(1, "Kyun cancel hua, likho")
  .max(200, "200 akshar tak likho");

// The public order form (the Worker checks it again, with the same rules). The name goes
// into the shop's WhatsApp messages, so it is a name only: no links, no extra lines.
export const orderCustomerSchema = z.object({
  name: z
    .string()
    .transform(oneLine)
    .pipe(
      z
        .string()
        .min(1, "Apna naam daalo")
        .max(100, "Naam bahut lamba hai")
        .regex(PERSON_NAME, "Sirf letters, number, space aur . , ' - ( ) likho"),
    ),
  phone: mobileSchema,
  address: z.string().transform(oneLine).pipe(z.string().max(500, "Pata 500 akshar tak likho")),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, "Email bahut lamba hai")
    .refine((v) => v === "" || z.email().safeParse(v).success, "Sahi email daalo, ya khali chhod do")
    .optional(),
});

export const paymentSchema = z
  .object({
    customer_id: z.string().min(1, "Customer chuno"),
    amount_paise: amountSchema,
    method: z.enum(["cash", "upi", "other"], "Kaise pay kiya, chuno"),
    paid_on: daySchema,
    note: optionalText(500, "Note 500 akshar tak likho"),
  })
  .refine((p) => p.paid_on <= todayIST(), { path: ["paid_on"], message: "Aage ki date nahi chalegi" });

export type FieldErrors = Record<string, string>;

// First message for each field, e.g. { email: "Sahi email daalo" }.
export function fieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    out[key] ??= issue.message;
  }
  return out;
}
