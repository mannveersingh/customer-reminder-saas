import { z } from "zod";

// Razorpay's API, called with a shop's own keys (never in a log or an error message).
// https://razorpay.com/docs/api/orders/create/
const API = "https://api.razorpay.com/v1";

export type Keys = { keyId: string; keySecret: string };
type Answer = { ok: true; data: unknown } | { ok: false; reason: "keys" | "refused" | "network" };

async function call({ keyId, keySecret }: Keys, path: string, body?: unknown): Promise<Answer> {
  try {
    const res = await fetch(`${API}${path}`, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Basic ${btoa(`${keyId}:${keySecret}`)}`, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 401) return { ok: false, reason: "keys" };
    if (!res.ok) return { ok: false, reason: res.status >= 500 ? "network" : "refused" };
    return { ok: true, data: await res.json() };
  } catch {
    return { ok: false, reason: "network" };
  }
}

// The test call before keys are saved: reads one payment, changes nothing.
export const tryKeys = (keys: Keys) => call(keys, "/payments?count=1");

const orderSchema = z.object({ id: z.string().regex(/^order_[A-Za-z0-9]{6,40}$/), amount: z.number() });

// `payment.capture`: Razorpay takes the money by itself, whatever the shop's account setting
// is. A payment that nobody captures would go back to the customer.
export async function createRazorpayOrder(keys: Keys, order: { amountPaise: number; receipt: string }) {
  const answer = await call(keys, "/orders", {
    amount: order.amountPaise,
    currency: "INR",
    receipt: order.receipt,
    payment: { capture: "automatic", capture_options: { automatic_expiry_period: 12, manual_expiry_period: 7200, refund_speed: "normal" } },
  });
  if (!answer.ok) return answer;
  const parsed = orderSchema.safeParse(answer.data);
  if (!parsed.success || parsed.data.amount !== order.amountPaise) return { ok: false as const, reason: "refused" as const };
  return { ok: true as const, id: parsed.data.id };
}

export const paymentSchema = z.object({
  id: z.string().regex(/^pay_[A-Za-z0-9]{6,40}$/),
  order_id: z.string().max(60).nullish(),
  amount: z.number().int(),
  currency: z.string(),
  status: z.string(),
});

// The payment of this Razorpay order that Razorpay has really received, or null.
export async function capturedPayment(keys: Keys, gatewayOrderId: string) {
  const answer = await call(keys, `/orders/${encodeURIComponent(gatewayOrderId)}/payments`);
  if (!answer.ok) return null;
  const list = z.object({ items: z.array(z.unknown()) }).safeParse(answer.data);
  for (const item of list.success ? list.data.items : []) {
    const p = paymentSchema.safeParse(item);
    if (p.success && p.data.status === "captured" && p.data.currency === "INR" && p.data.order_id === gatewayOrderId) return p.data;
  }
  return null;
}
