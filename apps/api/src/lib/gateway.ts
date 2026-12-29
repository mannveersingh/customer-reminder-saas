import type { Context } from "hono";
import type { AppEnv } from "../types";
import { log } from "./log";
import { inBackground, notify } from "./notify";
import { callFunction } from "./supabase";

export type ConfirmResult = "paid" | "test_paid" | "duplicate" | "unknown_order" | "amount_mismatch";

// Saves a payment that is proven: a correctly signed webhook, or Razorpay's own answer.
// The database matches order id and amount, and does it only once. Null: not saved, try again.
export async function confirmPayment(
  c: Context<AppEnv>,
  p: { businessId: string; eventId: string | null; gatewayOrderId: string; paymentId: string; amountPaise: number },
): Promise<ConfirmResult | null> {
  const { data, error } = await callFunction<{ result: ConfirmResult; order_id?: string }>(c.env, "gateway_confirm", {
    p_business_id: p.businessId,
    p_event_id: p.eventId,
    p_gateway_order_id: p.gatewayOrderId,
    p_payment_id: p.paymentId,
    p_amount_paise: p.amountPaise,
  });
  if (error) {
    log("gateway_confirm_failed", { reason: `db_${error.code ?? "unknown"}` });
    return null;
  }
  log("gateway_payment", { result: data.result, by: p.eventId ? "webhook" : "check" });
  if (data.result === "paid" && data.order_id) {
    inBackground(c, notify(c.env, data.order_id, () => ["payment_verified", "payment_received_owner"]));
  }
  return data.result;
}
