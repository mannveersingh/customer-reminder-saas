import { supabase } from "./supabase";
import { must } from "./useLoad";

export type Method = "cash" | "upi" | "other";
export const METHOD_LABELS: Record<Method, string> = { cash: "Cash", upi: "UPI", other: "Other" };

export type Payment = {
  id: string;
  amount_paise: number;
  method: Method;
  paid_on: string;
  note: string | null;
  customer: { id: string; name: string };
};

export type PaymentFilter = { from: string | null; method: Method | null };

export async function listPayments(businessId: string, filter: PaymentFilter, limit: number) {
  let query = supabase
    .from("payments")
    .select("id, amount_paise, method, paid_on, note, customer:customers(id, name)")
    .eq("business_id", businessId)
    .order("paid_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit);
  if (filter.from) query = query.gte("paid_on", filter.from);
  if (filter.method) query = query.eq("method", filter.method);
  return must(await query) as unknown as Payment[];
}

// Count and total for the same filter, worked out by the database (payment_totals in 0006).
export async function paymentTotals(businessId: string, filter: PaymentFilter) {
  const result = await supabase
    .rpc("payment_totals", { p_business_id: businessId, p_from: filter.from, p_method: filter.method })
    .single();
  const row = must(result) as { payments: number; total_paise: number };
  return { count: Number(row.payments), total: Number(row.total_paise) };
}

export type Udhaar = { customer_id: string; name: string; phone: string; opt_out_reminders: boolean; balance_paise: number };

// Customers who owe money, most first. Udhaar = delivered orders + done jobs - payments.
export async function udhaarList(businessId: string) {
  const result = await supabase
    .from("customer_summary")
    .select("customer_id, name, phone, opt_out_reminders, balance_paise")
    .eq("business_id", businessId)
    .gt("balance_paise", 0)
    .order("balance_paise", { ascending: false })
    .order("name")
    .limit(1000);
  return must(result) as Udhaar[];
}
