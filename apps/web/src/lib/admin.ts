import type { Plan } from "./business";
import type { PaidPlan, Period } from "./plans";
import { supabase } from "./supabase";
import { must } from "./useLoad";

// Asks the database, which decides from profiles.role. The admin pages also rely on
// RLS and on the admin functions' own checks, so this only decides what to show.
export async function isAdmin() {
  const { data, error } = await supabase.rpc("is_admin");
  if (error) throw error;
  return data === true;
}

export type AdminBusiness = {
  id: string;
  name: string;
  slug: string;
  type: "shop" | "service" | "both";
  plan: Plan;
  plan_expires_at: string | null;
  created_at: string;
  customers: number;
};

export async function adminBusinesses(search: string) {
  const result = await supabase.rpc("admin_list_businesses", { p_search: search });
  return must(result) as AdminBusiness[];
}

// One more link change for a shop that already changed it this month. Written in the shop's log.
export async function allowLinkChange(businessId: string) {
  const { error } = await supabase.rpc("admin_allow_link_change", { p_business_id: businessId });
  return error;
}

export type PendingPlanPayment = {
  id: string;
  plan: PaidPlan;
  period: Period;
  amount_paise: number;
  reference: string | null;
  screenshot_path: string | null;
  created_at: string;
  business: { id: string; name: string; slug: string; plan: Plan; plan_expires_at: string | null };
};

export async function pendingPlanPayments() {
  const result = await supabase
    .from("plan_payments")
    .select("id, plan, period, amount_paise, reference, screenshot_path, created_at, business:businesses(id, name, slug, plan, plan_expires_at)")
    .eq("status", "pending")
    .order("created_at")
    .limit(200);
  return must(result) as unknown as PendingPlanPayment[];
}

// Verify (sets the plan and end date) or reject. See admin_review_plan_payment in 0006.
export async function reviewPlanPayment(id: string, verify: boolean, note: string) {
  const { data, error } = await supabase.rpc("admin_review_plan_payment", { p_payment_id: id, p_verify: verify, p_note: note });
  return { result: data as { status: string; plan_expires_at: string | null } | null, error };
}
