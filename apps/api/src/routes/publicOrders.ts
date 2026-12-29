import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { confirmPayment } from "../lib/gateway";
import { log } from "../lib/log";
import { inBackground, notify } from "../lib/notify";
import { allowedHosts } from "../lib/origins";
import { capturedPayment, createRazorpayOrder } from "../lib/razorpay";
import { decryptSecret, keySecretContext } from "../lib/secretBox";
import { parseJson } from "../lib/validate";
import { callFunction, type DbError } from "../lib/supabase";
import { oneLine, PERSON_NAME } from "../lib/text";
import { verifyTurnstile } from "../lib/turnstile";
import type { EmailOrder } from "../lib/orderEmails";
import { upiLink, whatsappLink, type PlacedOrder } from "../lib/orderText";
import { clientIp, createLimiter } from "../middleware/rateLimit";
import type { AppEnv } from "../types";

// Same rules as the shop page's form (apps/web/src/lib/validation.ts). The name and address
// end up in WhatsApp messages, so they are cleaned to one line and the name is a name only.
const orderSchema = z.object({
  slug: z
    .string()
    .min(3)
    .max(50)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  request_id: z.uuid(),
  items: z
    .array(z.object({ product_id: z.uuid(), qty: z.number().int().min(1).max(99) }))
    .min(1)
    .max(50),
  customer: z.object({
    name: z.string().transform(oneLine).pipe(z.string().min(1).max(100).regex(PERSON_NAME)),
    phone: z.string().regex(/^[6-9]\d{9}$/),
    address: z.string().default("").transform(oneLine).pipe(z.string().max(500)),
    // Optional. Only for emails about this order.
    email: z.string().trim().toLowerCase().pipe(z.union([z.literal(""), z.email().max(254)])).default(""),
  }),
  turnstile_token: z.string().min(1).max(2048),
  // The shop page's random visitor number (publicVisits.ts). Anything odd is ignored: it must
  // never stop an order.
  visitor: z.uuid().optional().catch(undefined),
});

// Short codes raised by create_public_order() (0007_security_fixes.sql, called by the version in 0010).
const DB_ERRORS: Record<string, { status: 400 | 404 | 409 | 429; error: string }> = {
  shop_not_found: { status: 404, error: "Ye dukaan nahi mili." },
  shop_closed: { status: 409, error: "Dukaan abhi band hai. Thodi der baad try karo." },
  products_unavailable: { status: 409, error: "Kuch saaman ab nahi mil raha. Use cart se hata diya hai." },
  bad_items: { status: 400, error: "Cart ka saaman check karo." },
  total_too_large: { status: 400, error: "Ye order bahut bada hai. Thoda kam saaman chuno." },
  too_many_orders: { status: 429, error: "Is number se bahut orders aa gaye. Ek ghante baad try karo." },
  order_limit_reached: {
    status: 409,
    error: "Dukaan is mahine aur online order nahi le sakti. Dukaan ko call ya WhatsApp karo.",
  },
  // From claim_order_payment() (0008_email_notifications.sql).
  order_not_found: { status: 404, error: "Ye order nahi mila." },
  order_cancelled: { status: 409, error: "Ye order cancel ho chuka hai. Dukaan se baat karo." },
  already_paid: { status: 409, error: "Is order ka payment pehle hi mil chuka hai." },
  already_claimed: { status: 409, error: "Is order ka UTR pehle hi bheja ja chuka hai. Dukaan check kar rahi hai." },
  utr_used: { status: 409, error: "Ye UTR pehle hi kisi aur order ke liye use ho chuka hai. Sahi UTR daalo." },
  // The request id belongs to an order from another phone. The shop page then uses a new id.
  request_reused: { status: 409, error: "Order nahi ho paya. Phir try karo." },
};

function unavailableIds(error: DbError): string[] {
  try {
    const ids = JSON.parse(error.details ?? "[]") as unknown;
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

const perIp = createLimiter({ limit: 20, windowMs: 10 * 60_000 });
const perPhone = createLimiter({ limit: 5, windowMs: 10 * 60_000 });

export const publicOrders = new Hono<AppEnv>();

publicOrders.post(
  "/",
  bodyLimit({ maxSize: 16 * 1024, onError: (c) => c.json({ error: "Request is too large." }, 413) }),
  async (c) => {
    const ip = c.req.header("CF-Connecting-IP");
    const waitIp = perIp(clientIp(ip));
    if (waitIp) {
      c.header("Retry-After", String(waitIp));
      log("order_rejected", { reason: "rate_limit_ip" });
      return c.json({ error: "Is internet se bahut orders aa gaye. Thodi der baad try karo." }, 429);
    }

    const input = await parseJson(c, orderSchema);

    const check = await verifyTurnstile({
      secret: c.env.TURNSTILE_SECRET_KEY,
      token: input.turnstile_token,
      ip,
      hosts: allowedHosts(c.env.ALLOWED_ORIGINS),
    });
    if (!check.ok) {
      // Only the error codes: never the token or the secret.
      log("order_rejected", { reason: "turnstile", codes: check.codes.join(",") });
      // The shop page shows its own "security check" message for this code and gets a new token.
      return c.json({ error: "Security check failed. Please wait for a new check and try again.", code: "turnstile_failed" }, 403);
    }

    // Counted only after the security check, so requests with junk tokens can't use up
    // someone else's phone number.
    const waitPhone = perPhone(`${input.slug}:${input.customer.phone}`);
    if (waitPhone) {
      c.header("Retry-After", String(waitPhone));
      log("order_rejected", { reason: "rate_limit_phone" });
      return c.json({ error: DB_ERRORS.too_many_orders.error }, 429);
    }

    // Only product ids and quantities go to the database. Prices come from there.
    const { data, error } = await callFunction<PlacedOrder>(c.env, "create_public_order", {
      p_slug: input.slug,
      p_request_id: input.request_id,
      p_items: input.items.map((i) => ({ product_id: i.product_id, qty: i.qty })),
      p_name: input.customer.name,
      p_phone: input.customer.phone,
      p_address: input.customer.address,
      p_email: input.customer.email || null, // this version also accepts the shop's old link (0010)
    });

    if (error) {
      const known = error.code === "P0001" && error.message ? DB_ERRORS[error.message] : undefined;
      log("order_rejected", { reason: known ? String(error.message) : `db_${error.code ?? "unknown"}` });
      if (!known) return c.json({ error: "Order nahi ho paya. Phir try karo." }, 502);
      const body: { error: string; code: string; unavailable?: string[] } = { error: known.error, code: error.message! };
      if (error.message === "products_unavailable") body.unavailable = unavailableIds(error);
      return c.json(body, known.status);
    }

    log("order_created", { order: data.code, lines: data.items.length });
    inBackground(c, notify(c.env, data.order_id, () => ["order_placed_owner", "order_placed_customer"]));
    if (input.visitor) {
      const linked = callFunction(c.env, "link_visitor", { p_order_id: data.order_id, p_visitor: input.visitor });
      inBackground(c, linked.then(({ error }) => { if (error) log("visit_failed", { reason: `db_${error.code ?? "unknown"}` }); }));
    }
    return c.json(
      {
        order: {
          id: data.order_id,
          code: data.code,
          total_paise: data.total_paise,
          items: data.items,
          created_at: data.created_at,
        },
        upi_url: upiLink(data),
        whatsapp_url: whatsappLink(data),
      },
      201,
    );
  },
);

// ---- UPI payment check ----
// The order id is a random uuid that only the customer's phone and the shop have, so it works
// as the key to the order here. Nothing is paid or verified by these requests: the shop checks
// its bank or UPI app and decides in the dashboard.

const perIpClaims = createLimiter({ limit: 10, windowMs: 10 * 60_000 });

// 12 digits in UPI apps; some banks show up to 22 letters and digits. Same rule as the shop
// page (orderUtrSchema in apps/web/src/lib/validation.ts) and the database (0008).
const claimSchema = z.object({
  utr: z
    .string()
    .max(60)
    .transform((v) => v.replace(/\s+/g, "").toUpperCase())
    .pipe(z.string().regex(/^(?=.*\d)[A-Z0-9]{12,22}$/)),
});

// "I have paid": saves the UTR and asks the shop to check.
publicOrders.post("/:id/payment", bodyLimit({ maxSize: 1024, onError: (c) => c.json({ error: "Request is too large." }, 413) }), async (c) => {
  const wait = perIpClaims(clientIp(c.req.header("CF-Connecting-IP")));
  if (wait) {
    c.header("Retry-After", String(wait));
    return c.json({ error: "Bahut baar try ho gaya. Thodi der baad phir try karo." }, 429);
  }
  const id = z.uuid().safeParse(c.req.param("id"));
  if (!id.success) return c.json({ error: DB_ERRORS.order_not_found.error, code: "order_not_found" }, 404);
  const { utr } = await parseJson(c, claimSchema);

  const { data, error } = await callFunction<{ payment: string; changed: boolean }>(c.env, "claim_order_payment", { p_order_id: id.data, p_utr: utr });
  if (error) {
    const known = error.code === "P0001" && error.message ? DB_ERRORS[error.message] : undefined;
    log("payment_claim_rejected", { reason: known ? String(error.message) : `db_${error.code ?? "unknown"}` });
    if (!known) return c.json({ error: "UTR save nahi hua. Phir try karo." }, 502);
    return c.json({ error: known.error, code: error.message! }, known.status);
  }
  if (data.changed) {
    log("payment_claimed");
    inBackground(c, notify(c.env, id.data, () => ["payment_claimed"]));
  }
  return c.json({ payment: data.payment });
});

// The payment state only, for the customer's order page. No UTR and no personal data.
publicOrders.get("/:id/payment", async (c) => {
  const id = z.uuid().safeParse(c.req.param("id"));
  const result = id.success ? await callFunction<string | null>(c.env, "public_order_payment", { p_order_id: id.data }) : null;
  if (result?.error) return c.json({ error: "Payment check nahi hua. Phir try karo." }, 502);
  if (!result?.data) return c.json({ error: DB_ERRORS.order_not_found.error, code: "order_not_found" }, 404);
  return c.json({ payment: result.data });
});

// ---- Online payment (UPI / card) with the shop's own Razorpay account ----
// The customer pays Razorpay in its own window. "Paid" is only ever saved from Razorpay's own
// word: its signed webhook, or its answer when we ask it here with the shop's keys. What the
// customer's browser says is never believed.

const perIpOnline = createLimiter({ limit: 30, windowMs: 10 * 60_000 });

// gateway_for_order() in supabase/migrations/0009_brand_product.sql
type OnlineOrder = {
  business_id: string;
  business_name: string;
  code: string;
  key_id: string;
  key_secret_enc: string;
  test: boolean;
  due_paise: number;
  blocked: "already_paid" | "order_cancelled" | "already_claimed" | null;
  open: { id: string; amount_paise: number }[];
};

const NO_ONLINE = { error: "Online payment abhi nahi chal raha. Neeche UPI se pay karo.", code: "online_unavailable" };

async function onlineOrder(c: Context<AppEnv>) {
  const wait = perIpOnline(clientIp(c.req.header("CF-Connecting-IP")));
  if (wait) {
    c.header("Retry-After", String(wait));
    return { fail: c.json({ error: "Bahut baar try ho gaya. Thodi der baad phir try karo." }, 429) };
  }
  const id = z.uuid().safeParse(c.req.param("id"));
  if (!id.success) return { fail: c.json({ error: DB_ERRORS.order_not_found.error, code: "order_not_found" }, 404) };
  const { data: o, error } = await callFunction<OnlineOrder>(c.env, "gateway_for_order", { p_order_id: id.data });
  if (error) {
    if (error.message === "order_not_found") return { fail: c.json({ error: DB_ERRORS.order_not_found.error, code: "order_not_found" }, 404) };
    return { fail: c.json(NO_ONLINE, error.message === "gateway_off" ? 409 : 502) };
  }
  const keySecret = await decryptSecret(c.env, o.key_secret_enc, keySecretContext(o.business_id));
  if (!keySecret) {
    log("gateway_failed", { reason: "secret_unreadable" });
    return { fail: c.json(NO_ONLINE, 503) };
  }
  return { id: id.data, o, keys: { keyId: o.key_id, keySecret } };
}

// Opens a payment for what is still due. The amount comes from the database.
publicOrders.post("/:id/online", async (c) => {
  const found = await onlineOrder(c);
  if (found.fail) return found.fail;
  const { id, o, keys } = found;
  if (o.blocked) return c.json({ error: DB_ERRORS[o.blocked].error, code: o.blocked }, 409);
  if (o.due_paise < 100) return c.json(NO_ONLINE, 409); // Razorpay takes ₹1 and more

  let gatewayOrderId = o.open.find((g) => g.amount_paise === o.due_paise)?.id;
  if (!gatewayOrderId) {
    const made = await createRazorpayOrder(keys, { amountPaise: o.due_paise, receipt: `order-${o.code}` });
    if (!made.ok) {
      log("gateway_failed", { reason: made.reason });
      return c.json(NO_ONLINE, 502);
    }
    const saved = await callFunction(c.env, "gateway_save_order", {
      p_order_id: id,
      p_key_id: o.key_id,
      p_gateway_order_id: made.id,
      p_amount_paise: o.due_paise,
    });
    if (saved.error) return c.json(NO_ONLINE, 502); // nobody pays an order that we can't match
    gatewayOrderId = made.id;
  }
  return c.json({ key_id: o.key_id, gateway_order_id: gatewayOrderId, amount_paise: o.due_paise, shop: o.business_name, test: o.test });
});

// After the payment window: ask Razorpay, so the customer doesn't wait for the webhook.
publicOrders.post("/:id/online/check", async (c) => {
  const found = await onlineOrder(c);
  if (found.fail) return found.fail;
  const { id, o, keys } = found;
  let testPaid = false;
  for (const open of o.open) {
    const payment = await capturedPayment(keys, open.id);
    if (!payment) continue;
    const result = await confirmPayment(c, {
      businessId: o.business_id,
      eventId: null,
      gatewayOrderId: open.id,
      paymentId: payment.id,
      amountPaise: payment.amount,
    });
    testPaid ||= result === "test_paid";
  }
  const state = await callFunction<string | null>(c.env, "public_order_payment", { p_order_id: id });
  if (state.error || !state.data) return c.json({ error: "Payment check nahi hua. Phir try karo." }, 502);
  return c.json({ payment: state.data, test_paid: testPaid });
});

// The order page opened from the customer's email, maybe on another device. Only what that page
// shows: no name, phone, address, email or UTR. The shop page compares `shop` with the shop it
// has open, so a link can't show one shop's name with another shop's UPI ID.
publicOrders.get("/:id", async (c) => {
  const id = z.uuid().safeParse(c.req.param("id"));
  const result = id.success ? await callFunction<EmailOrder | null>(c.env, "order_for_email", { p_order_id: id.data, p_owner: null }) : null;
  if (result?.error) return c.json({ error: "Order nahi khula. Phir try karo." }, 502);
  const o = result?.data;
  if (!o) return c.json({ error: DB_ERRORS.order_not_found.error, code: "order_not_found" }, 404);
  return c.json({
    order: { id: o.order_id, code: o.code, total_paise: o.total_paise, items: o.items, created_at: o.created_at },
    upi_url: upiLink(o),
    shop: { name: o.business_name, upi_id: o.business_upi },
  });
});
