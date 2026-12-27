import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { parseJson } from "../lib/validate";
import { callFunction, type DbError } from "../lib/supabase";
import { verifyTurnstile } from "../lib/turnstile";
import { upiLink, whatsappLink, type PlacedOrder } from "../lib/orderText";
import { clientIp, createLimiter } from "../middleware/rateLimit";
import type { AppEnv } from "../types";

// Logs carry only an event name and non-personal facts. Never a name, phone,
// address, IP address or request body.
function log(event: string, facts: Record<string, string | number> = {}) {
  console.log(JSON.stringify({ event, ...facts }));
}

const orderSchema = z.object({
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(50),
  request_id: z.uuid(),
  items: z
    .array(z.object({ product_id: z.uuid(), qty: z.number().int().min(1).max(99) }))
    .min(1)
    .max(50),
  customer: z.object({
    name: z.string().trim().min(1).max(100),
    phone: z.string().regex(/^[6-9]\d{9}$/),
    address: z.string().trim().max(500).default(""),
  }),
  turnstile_token: z.string().min(1).max(2048),
});

// Short codes raised by create_public_order() in 0004_shop.sql.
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

    const waitPhone = perPhone(`${input.slug}:${input.customer.phone}`);
    if (waitPhone) {
      c.header("Retry-After", String(waitPhone));
      log("order_rejected", { reason: "rate_limit_phone" });
      return c.json({ error: DB_ERRORS.too_many_orders.error }, 429);
    }

    if (!(await verifyTurnstile(c.env.TURNSTILE_SECRET_KEY, input.turnstile_token, ip))) {
      log("order_rejected", { reason: "turnstile" });
      return c.json({ error: "Security check failed. Please try again." }, 403);
    }

    // Only product ids and quantities go to the database. Prices come from there.
    const { data, error } = await callFunction<PlacedOrder>(c.env, "create_public_order", {
      p_slug: input.slug,
      p_request_id: input.request_id,
      p_items: input.items.map((i) => ({ product_id: i.product_id, qty: i.qty })),
      p_name: input.customer.name,
      p_phone: input.customer.phone,
      p_address: input.customer.address,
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
