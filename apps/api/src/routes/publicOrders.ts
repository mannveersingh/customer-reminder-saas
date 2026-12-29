import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { log } from "../lib/log";
import { inBackground, notify } from "../lib/notify";
import { allowedHosts } from "../lib/origins";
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
});

// Short codes raised by create_public_order() (newest version: 0007_security_fixes.sql).
const DB_ERRORS: Record<string, { status: 400 | 404 | 409 | 429; error: string }> = {
  shop_not_found: { status: 404, error: "This shop was not found." },
  shop_closed: { status: 409, error: "This shop is closed right now. Please try again later." },
  products_unavailable: { status: 409, error: "Some items are not available any more. They were taken out of your cart." },
  bad_items: { status: 400, error: "Please check the items in your cart." },
  total_too_large: { status: 400, error: "This order is too large. Please order fewer items." },
  too_many_orders: { status: 429, error: "Too many orders from this number. Please try again in an hour." },
  order_limit_reached: {
    status: 409,
    error: "This shop can't take more online orders this month. Please call or WhatsApp the shop.",
  },
  // From claim_order_payment() (0008_email_notifications.sql).
  order_not_found: { status: 404, error: "Ye order nahi mila." },
  order_cancelled: { status: 409, error: "Ye order cancel ho chuka hai. Dukaan se baat karo." },
  already_paid: { status: 409, error: "Is order ka payment pehle hi mil chuka hai." },
  already_claimed: { status: 409, error: "Is order ka UTR pehle hi bheja ja chuka hai. Dukaan check kar rahi hai." },
  utr_used: { status: 409, error: "Ye UTR pehle hi kisi aur order ke liye use ho chuka hai. Sahi UTR daalo." },
  // The request id belongs to an order from another phone. The shop page then uses a new id.
  request_reused: { status: 409, error: "Could not place the order. Please try again." },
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
      return c.json({ error: "Too many orders from this network. Please try again later." }, 429);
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
      ...(input.customer.email && { p_email: input.customer.email }),
    });

    if (error) {
      const known = error.code === "P0001" && error.message ? DB_ERRORS[error.message] : undefined;
      log("order_rejected", { reason: known ? String(error.message) : `db_${error.code ?? "unknown"}` });
      if (!known) return c.json({ error: "Could not place the order. Please try again." }, 502);
      const body: { error: string; code: string; unavailable?: string[] } = { error: known.error, code: error.message! };
      if (error.message === "products_unavailable") body.unavailable = unavailableIds(error);
      return c.json(body, known.status);
    }

    log("order_created", { order: data.code, lines: data.items.length });
    inBackground(c, notify(c.env, data.order_id, () => ["order_placed_owner", "order_placed_customer"], { slug: input.slug }));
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
  if (result?.error) return c.json({ error: "Could not check the payment. Please try again." }, 502);
  if (!result?.data) return c.json({ error: DB_ERRORS.order_not_found.error, code: "order_not_found" }, 404);
  return c.json({ payment: result.data });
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
