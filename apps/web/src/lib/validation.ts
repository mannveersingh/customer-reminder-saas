import { z } from "zod";

// Our CSP blocks eval(). Without this, Zod probes for it and the browser logs a CSP violation.
z.config({ jitless: true });

// Same list as the slug check in supabase/migrations/0001_init.sql. Change both together.
export const RESERVED_SLUGS = [
  "admin", "api", "app", "assets", "auth", "dashboard", "health", "help", "home", "login",
  "logout", "public", "settings", "shop", "signup", "static", "support", "www",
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
