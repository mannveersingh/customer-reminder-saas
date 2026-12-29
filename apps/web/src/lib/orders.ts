import { API_URL } from "./shop";
import { supabase } from "./supabase";
import { must } from "./useLoad";

export type OrderStatus = "new" | "confirmed" | "delivered" | "cancelled";
export type PaymentStatus = "pending" | "paid" | "partial";
// The customer's UPI payment, checked by the owner (0008_email_notifications.sql).
export type PaymentClaim = "unpaid" | "payment_claimed" | "verified" | "rejected";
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
  customer_email: string | null;
  payment_claim: PaymentClaim;
  payment_utr: string | null;
  gateway_payment_id: string | null; // paid online through the shop's Razorpay account
};

export const ORDER_COLUMNS =
  "id, created_at, status, payment_status, total_paise, items, customer_id, customer_name, customer_phone, customer_address, " +
  "customer_email, payment_claim, payment_utr, gateway_payment_id";

export const ORDER_STATUSES: { id: OrderStatus; label: string }[] = [
  { id: "new", label: "New" },
  { id: "confirmed", label: "Confirmed" },
  { id: "delivered", label: "Delivered" },
  { id: "cancelled", label: "Cancelled" },
];

export const PAYMENT_LABELS: Record<PaymentStatus, string> = { pending: "Unpaid", paid: "Paid", partial: "Part paid" };

// One badge for both: a UPI payment to check comes first, then what is recorded as paid.
export function paymentBadge(o: Pick<Order, "payment_status" | "payment_claim"> & Partial<Pick<Order, "gateway_payment_id">>): { tone: "green" | "amber" | "red" | "gray"; text: string } {
  if (o.payment_claim === "payment_claimed") return { tone: "amber", text: "Payment check karo" };
  if (o.payment_claim === "verified" && o.gateway_payment_id) return { tone: "green", text: "Paid online" };
  if (o.payment_claim === "verified") return { tone: "green", text: "Verified" };
  if (o.payment_status === "paid") return { tone: "green", text: PAYMENT_LABELS.paid };
  if (o.payment_claim === "rejected") return { tone: "red", text: "Rejected" };
  return { tone: "gray", text: PAYMENT_LABELS[o.payment_status] };
}

// Verify or reject a UPI payment. The database checks that the order is the owner's, and on
// Verify also records the payment.
export async function reviewPayment(orderId: string, verify: boolean) {
  const { error } = await supabase.rpc("review_order_payment", { p_order_id: orderId, p_verify: verify });
  if (!error && verify) void emailCustomer(orderId, "payment");
  return error;
}

// Asks the Worker to email the customer about a change that is already saved. Never an error
// on screen: the change itself worked, and without an email address nothing is sent.
export async function emailCustomer(orderId: string, event: "status" | "payment") {
  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return;
    await fetch(`${API_URL}/owner/orders/${orderId}/notify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
      body: JSON.stringify({ event }),
      keepalive: true, // also when the owner leaves the page right away
    });
  } catch {
    // no email this time
  }
}

// Same number as enforce_plan_limit() in 0001_init.sql: free plan, orders per month.
export { ORDER_LIMITS } from "./limits";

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
  return { rows: must(result) as unknown as Order[], total: result.count ?? 0 };
}

// UPI payments that wait for the owner's check, oldest first, whatever the order's status.
export async function listClaimedPayments(businessId: string) {
  const result = await supabase
    .from("orders")
    .select(ORDER_COLUMNS)
    .eq("business_id", businessId)
    .eq("payment_claim", "payment_claimed")
    .order("created_at", { ascending: true })
    .limit(50);
  return must(result) as unknown as Order[];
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
    supabase.from("orders").select(`${ORDER_COLUMNS}, customer:customers(opt_out_reminders)`).eq("business_id", businessId).eq("id", id).maybeSingle().then(must),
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
  const optedOut = Boolean((order as unknown as { customer: { opt_out_reminders: boolean } | null }).customer?.opt_out_reminders);
  return { optedOut, order: order as unknown as Order, payments: list, paid: list.reduce((sum, p) => sum + p.amount_paise, 0) };
}
