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
