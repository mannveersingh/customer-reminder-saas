import { APP_NAME, PLAN_PRICES, PLATFORM_UPI_ID } from "../config";
import { CUSTOMER_LIMITS, effectivePlan, type Business, type Plan } from "./business";
import type { PreparedPhoto } from "./images";
import { upiAmount } from "./money";
import { ORDER_LIMITS } from "./orders";
import { PRODUCT_LIMITS } from "./products";
import { supabase } from "./supabase";
import type { PostgrestError } from "@supabase/supabase-js";
import { must } from "./useLoad";
import { uuid } from "./uuid";

export type PaidPlan = "lite" | "pro";
export type Period = "monthly" | "yearly";

export const PLAN_NAMES: Record<Plan, string> = { free: "Free", lite: "Lite", pro: "Pro" };
export const PERIOD_DAYS: Record<Period, number> = { monthly: 30, yearly: 365 }; // same as 0006

// What each plan allows. null = no limit. The numbers come from the database rules.
export const PLAN_LIMITS = (["free", "lite", "pro"] as Plan[]).map((plan) => ({
  plan,
  customers: CUSTOMER_LIMITS[plan],
  products: PRODUCT_LIMITS[plan],
  ordersPerMonth: ORDER_LIMITS[plan],
}));

export function planPrice(plan: PaidPlan, period: Period): number {
  return PLAN_PRICES[plan][period];
}

// A paid plan whose end date has passed: free limits apply, nothing is deleted.
export function planExpired(b: Pick<Business, "plan" | "plan_expires_at">) {
  return b.plan !== "free" && effectivePlan(b) === "free";
}

// Only a real-looking UPI ID turns on plan payments.
export const PLAN_PAYMENTS_ON = /^[A-Za-z0-9._-]+@[A-Za-z][A-Za-z0-9.-]*$/.test(PLATFORM_UPI_ID);

export function platformUpiLink(plan: PaidPlan, period: Period, slug: string) {
  const note = `${PLAN_NAMES[plan]} ${period} ${slug}`.slice(0, 50);
  return (
    `upi://pay?pa=${PLATFORM_UPI_ID}&pn=${encodeURIComponent(APP_NAME)}` +
    `&am=${upiAmount(planPrice(plan, period))}&cu=INR&tn=${encodeURIComponent(note)}`
  );
}

export type PlanPayment = {
  id: string;
  plan: PaidPlan;
  period: Period;
  amount_paise: number;
  reference: string | null;
  status: "pending" | "verified" | "rejected";
  review_note: string | null;
  created_at: string;
  reviewed_at: string | null;
};

export const PLAN_PAYMENT_COLUMNS = "id, plan, period, amount_paise, reference, status, review_note, created_at, reviewed_at";

export async function listPlanPayments(businessId: string) {
  const result = await supabase
    .from("plan_payments")
    .select(PLAN_PAYMENT_COLUMNS)
    .eq("business_id", businessId)
    .order("created_at", { ascending: false })
    .limit(20);
  return must(result) as PlanPayment[];
}

const PROOFS = "plan-payment-proofs";

// Sends the payment for checking: status 'pending' until an admin verifies it.
export async function submitPlanPayment(
  businessId: string,
  input: { plan: PaidPlan; period: Period; reference: string; screenshot: PreparedPhoto | null },
): Promise<{ error: PostgrestError | { code: "upload"; message: string } | null }> {
  let screenshotPath: string | null = null;
  if (input.screenshot) {
    screenshotPath = `${businessId}/${uuid()}.${input.screenshot.ext}`;
    const up = await supabase.storage
      .from(PROOFS)
      .upload(screenshotPath, await input.screenshot.main.arrayBuffer(), { contentType: input.screenshot.main.type, upsert: false });
    if (up.error) return { error: { code: "upload", message: "Could not upload the screenshot." } };
  }
  const { error } = await supabase.from("plan_payments").insert({
    business_id: businessId,
    plan: input.plan,
    period: input.period,
    amount_paise: planPrice(input.plan, input.period),
    method: "upi",
    reference: input.reference,
    screenshot_path: screenshotPath,
  });
  if (error && screenshotPath) await supabase.storage.from(PROOFS).remove([screenshotPath]);
  return { error };
}

// Links an admin can open for a few minutes (the bucket is private).
export async function screenshotLinks(paths: string[]) {
  if (paths.length === 0) return new Map<string, string>();
  const { data } = await supabase.storage.from(PROOFS).createSignedUrls(paths, 600);
  return new Map((data ?? []).filter((d) => d.signedUrl && d.path).map((d) => [d.path!, d.signedUrl!]));
}
