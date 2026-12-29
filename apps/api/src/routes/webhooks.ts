import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { confirmPayment } from "../lib/gateway";
import { log } from "../lib/log";
import { paymentSchema } from "../lib/razorpay";
import { decryptSecret, validSignature, webhookSecretContext } from "../lib/secretBox";
import { callFunction } from "../lib/supabase";
import type { AppEnv } from "../types";

// Messages from Razorpay. Each shop has its own address and its own secret. Nothing in the
// message is believed before its signature is checked against the exact text that arrived.
// https://razorpay.com/docs/webhooks/validate-test/

const eventSchema = z.object({
  event: z.string(),
  payload: z.object({ payment: z.object({ entity: paymentSchema }) }),
});
const PAID_EVENTS = ["payment.captured", "order.paid"];

export const webhooks = new Hono<AppEnv>();

webhooks.post("/razorpay/:id", bodyLimit({ maxSize: 256 * 1024, onError: (c) => c.json({ error: "Too large" }, 413) }), async (c) => {
  const id = z.uuid().safeParse(c.req.param("id"));
  if (!id.success) return c.json({ error: "Not found" }, 404);
  const { data: gateway, error } = await callFunction<{ business_id: string; webhook_secret_enc: string } | null>(c.env, "gateway_for_webhook", {
    p_gateway_id: id.data,
  });
  // 5xx: Razorpay sends the message again later.
  if (error) return c.json({ error: "Try again" }, 503);
  if (!gateway) return c.json({ error: "Not found" }, 404);

  const secret = await decryptSecret(c.env, gateway.webhook_secret_enc, webhookSecretContext(gateway.business_id));
  if (!secret) {
    log("webhook_failed", { reason: "secret_unreadable" });
    return c.json({ error: "Try again" }, 503);
  }
  const body = await c.req.text();
  if (!(await validSignature(secret, body, c.req.header("X-Razorpay-Signature") ?? ""))) {
    log("webhook_refused", { reason: "signature" });
    return c.json({ error: "Bad signature" }, 401);
  }

  let json: unknown = null;
  try {
    json = JSON.parse(body);
  } catch {
    // handled below: not an event we know
  }
  const event = eventSchema.safeParse(json);
  const payment = event.success ? event.data.payload.payment.entity : null;
  if (!event.success || !payment?.order_id || !PAID_EVENTS.includes(event.data.event) || payment.status !== "captured" || payment.currency !== "INR") {
    return c.json({ ok: true, ignored: true });
  }

  const result = await confirmPayment(c, {
    businessId: gateway.business_id,
    // The same id comes with every repeat of one message.
    eventId: (c.req.header("X-Razorpay-Event-Id") || `${event.data.event}:${payment.id}`).slice(0, 100),
    gatewayOrderId: payment.order_id,
    paymentId: payment.id,
    amountPaise: payment.amount,
  });
  return result ? c.json({ ok: true }) : c.json({ error: "Try again" }, 503);
});
