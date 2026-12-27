import type { Plan } from "./business";
import { supabase } from "./supabase";
import { must } from "./useLoad";

export type OrderStatus = "new" | "confirmed" | "delivered" | "cancelled";
export type PaymentStatus = "pending" | "paid" | "partial";
export type OrderItem = { product_id: string; name: string; unit: string | null; qty: number; price_paise: number; line_paise: number };

export type Order = {
  id: string;
  created_at: string;
  status: OrderStatus;
  payment_status: PaymentStatus;
  total_paise: number;
  items: OrderItem[];
  customer_id: string | null;
  customer_name: string;
  customer_phone: string;
  customer_address: string | null;
};

export const ORDER_COLUMNS =
  "id, created_at, status, payment_status, total_paise, items, customer_id, customer_name, customer_phone, customer_address";

export const ORDER_STATUSES: { id: OrderStatus; label: string }[] = [
  { id: "new", label: "New" },
  { id: "confirmed", label: "Confirmed" },
  { id: "delivered", label: "Delivered" },
  { id: "cancelled", label: "Cancelled" },
];

export const PAYMENT_LABELS: Record<PaymentStatus, string> = { pending: "Not paid", paid: "Paid", partial: "Part paid" };

// Same number as enforce_plan_limit() in 0001_init.sql: free plan, orders per month.
export const ORDER_LIMITS: Record<Plan, number | null> = { free: 30, lite: null, pro: null };

// The short code customers see: "3F9A2C"
export function orderCode(id: string) {
  return id.slice(0, 6).toUpperCase();
}

export async function listOrders(businessId: string, status: OrderStatus | "all", limit: number) {
  let query = supabase
    .from("orders")
    .select(ORDER_COLUMNS, { count: "exact" })
    .eq("business_id", businessId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (status !== "all") query = query.eq("status", status);
  const result = await query;
  return { rows: must(result) as Order[], total: result.count ?? 0 };
}

// Orders since the 1st of this month in India time (what the free plan counts).
export async function ordersThisMonth(businessId: string, today: string) {
  const result = await supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("business_id", businessId)
    .gte("created_at", `${today.slice(0, 8)}01T00:00:00+05:30`);
  must(result);
  return result.count ?? 0;
}

export async function getOrder(businessId: string, id: string) {
  const [order, payments] = await Promise.all([
    supabase.from("orders").select(ORDER_COLUMNS).eq("business_id", businessId).eq("id", id).maybeSingle().then(must),
    supabase
      .from("payments")
      .select("id, amount_paise, method, paid_on")
      .eq("business_id", businessId)
      .eq("order_id", id)
      .order("created_at")
      .then(must),
  ]);
  if (!order) return null;
  const list = payments as { id: string; amount_paise: number; method: string; paid_on: string }[];
  return { order: order as Order, payments: list, paid: list.reduce((sum, p) => sum + p.amount_paise, 0) };
}
