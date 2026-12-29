import type { Plan } from "./business"; // type only: this file must not load Supabase

// What each plan allows. null = no limit. Same numbers as enforce_plan_limit() in the
// database (newest version: 0007_security_fixes.sql). Cancelled orders don't count.
// The free plan also has ceilings the app doesn't list, far above normal use:
// 10000 reminders, 500 machines, 2000 jobs and 5000 payments.
// Kept free of other imports so the public landing page can show them without loading the app.
export const CUSTOMER_LIMITS: Record<Plan, number | null> = { free: 50, lite: 500, pro: null };
export const PRODUCT_LIMITS: Record<Plan, number | null> = { free: 20, lite: 200, pro: null };
export const ORDER_LIMITS: Record<Plan, number | null> = { free: 30, lite: null, pro: null };

export const PLAN_NAMES: Record<Plan, string> = { free: "Free", lite: "Lite", pro: "Pro" };

export const PLAN_LIMITS = (["free", "lite", "pro"] as Plan[]).map((plan) => ({
  plan,
  customers: CUSTOMER_LIMITS[plan],
  products: PRODUCT_LIMITS[plan],
  ordersPerMonth: ORDER_LIMITS[plan],
}));

const count = (n: number | null, what: string) => (n === null ? `Unlimited ${what}` : `${n} ${what}`);

// What each plan's card lists on the landing page and the Plans page, most important first.
// Prices are in config.ts (PLAN_PRICES). Only features the app has today: add a line when a
// new one is built.
export const PLAN_FEATURES: Record<Plan, string[]> = {
  free: [
    count(CUSTOMER_LIMITS.free, "customers"),
    count(PRODUCT_LIMITS.free, "products / services"),
    count(ORDER_LIMITS.free, "orders har mahine"),
    "Due list",
    "WhatsApp reminders",
  ],
  lite: [
    count(CUSTOMER_LIMITS.lite, "customers"),
    count(PRODUCT_LIMITS.lite, "products"),
    count(ORDER_LIMITS.lite, "orders"),
    "Udhaar reports",
    "CSV export",
    "Free plan ka sab kuch",
  ],
  pro: ["Unlimited customers aur products", "AMC tracking", "Priority support", "Lite plan ka sab kuch"],
};
