import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { upiAmount } from "./money";
import { PLAN_PRICES } from "../config";
import { CUSTOMER_LIMITS, ORDER_LIMITS, PRODUCT_LIMITS } from "./limits";
import { formatPaise } from "./money";
import { PERIOD_DAYS, PLAN_FEATURES, PLAN_LIMITS, planExpired } from "./plans";
import { utrSchema } from "./validation";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("plans", () => {
  it("writes UPI amounts without floating point", () => {
    expect(upiAmount(499900)).toBe("4999.00");
    expect(upiAmount(37850)).toBe("378.50");
    expect(upiAmount(5)).toBe("0.05");
  });

  it("takes the 12-digit UTR only, as the database does", () => {
    expect(utrSchema.parse(" 4123 4567 8901 ")).toBe("412345678901");
    for (const bad of ["123", "41234567890", "4123456789012", "4123-4567-8901", "UTR412345678901", "T2412281234AB", ""]) {
      expect(utrSchema.safeParse(bad).success, bad).toBe(false);
    }
  });

  it("has the launch prices", () => {
    expect(PLAN_PRICES).toEqual({ lite: { monthly: 49900, yearly: 499900 }, pro: { monthly: 99900, yearly: 999900 } });
    expect([PLAN_PRICES.lite.monthly, PLAN_PRICES.lite.yearly, PLAN_PRICES.pro.monthly, PLAN_PRICES.pro.yearly].map(formatPaise)).toEqual([
      "₹499",
      "₹4,999",
      "₹999",
      "₹9,999",
    ]);
  });

  it("lists each plan's limits from the same numbers the database uses", () => {
    expect(PLAN_FEATURES.free.slice(0, 3)).toEqual([
      `${CUSTOMER_LIMITS.free} customers`,
      `${PRODUCT_LIMITS.free} products / services`,
      `${ORDER_LIMITS.free} orders har mahine`,
    ]);
    expect(PLAN_FEATURES.free.slice(0, 3)).toEqual(["50 customers", "20 products / services", "30 orders har mahine"]);
    expect(PLAN_FEATURES.lite.slice(0, 3)).toEqual(["500 customers", "200 products", "Unlimited orders"]);
    expect(PLAN_FEATURES.pro[0]).toBe("Unlimited customers aur products");
    expect([CUSTOMER_LIMITS.pro, PRODUCT_LIMITS.pro, ORDER_LIMITS.lite, ORDER_LIMITS.pro]).toEqual([null, null, null, null]);
  });

  it("knows when a paid plan has ended", () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    const future = new Date(Date.now() + 86_400_000).toISOString();
    expect(planExpired({ plan: "lite", plan_expires_at: past })).toBe(true);
    expect(planExpired({ plan: "pro", plan_expires_at: future })).toBe(false);
    expect(planExpired({ plan: "lite", plan_expires_at: null })).toBe(false);
    expect(planExpired({ plan: "free", plan_expires_at: past })).toBe(false);
  });

  it("compares the plans with the database limits", () => {
    expect(PLAN_LIMITS).toEqual([
      { plan: "free", customers: 50, products: 20, ordersPerMonth: 30 },
      { plan: "lite", customers: 500, products: 200, ordersPerMonth: null },
      { plan: "pro", customers: null, products: null, ordersPerMonth: null },
    ]);
  });

  it("adds the same days as the admin review in the database", () => {
    const sql = readFileSync(new URL("../../../../supabase/migrations/0006_plans_admin.sql", import.meta.url), "utf8");
    expect(sql).toContain(`when 'yearly' then interval '${PERIOD_DAYS.yearly} days' else interval '${PERIOD_DAYS.monthly} days'`);
  });

  it("builds the platform UPI link from config", async () => {
    vi.stubEnv("VITE_PLATFORM_UPI_ID", "owner@okhdfcbank");
    const plans = await import("./plans");
    expect(plans.PLAN_PAYMENTS_ON).toBe(true);
    expect(plans.platformUpiLink("lite", "yearly", "sharma-kirana")).toMatch(
      /^upi:\/\/pay\?pa=owner@okhdfcbank&pn=[^&]+&am=4999\.00&cu=INR&tn=Lite%20yearly%20sharma-kirana$/,
    );
  });

  it("turns plan payments off without a real UPI ID", async () => {
    vi.stubEnv("VITE_PLATFORM_UPI_ID", "not a upi id");
    expect((await import("./plans")).PLAN_PAYMENTS_ON).toBe(false);
  });
});
