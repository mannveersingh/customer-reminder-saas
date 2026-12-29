import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { strictCors } from "./middleware/cors";
import { rateLimit } from "./middleware/rateLimit";
import { securityHeaders } from "./middleware/securityHeaders";
import { ownerOrders } from "./routes/ownerOrders";
import { log } from "./lib/log";
import { callFunction } from "./lib/supabase";
import { ownerDomain } from "./routes/ownerDomain";
import { ownerPayments } from "./routes/ownerPayments";
import { ownerStaff } from "./routes/ownerStaff";
import { publicOrders } from "./routes/publicOrders";
import { publicShops } from "./routes/publicShops";
import { publicVisits } from "./routes/publicVisits";
import { webhooks } from "./routes/webhooks";
import { shopDomains } from "./shopDomains";
import type { AppEnv, Bindings } from "./types";

const app = new Hono<AppEnv>();

// Before everything else: www.rameshkirana.com is a shop's page, not this API.
app.use("*", shopDomains((request, env, ctx) => app.fetch(request, env, ctx)));
app.use("*", securityHeaders);
app.use("*", strictCors);
// Razorpay sends the messages of all shops from a few addresses, so they have their own limit.
const visitors = rateLimit({ limit: 60, windowMs: 60_000 });
const razorpay = rateLimit({ limit: 1200, windowMs: 60_000 });
// Counting visits must never use up the limit of someone who wants to order.
const counting = rateLimit({ limit: 120, windowMs: 60_000 });
app.use("*", (c, next) => {
  const path = c.req.path;
  return (path.startsWith("/webhooks/") ? razorpay : path.startsWith("/public/visits") ? counting : visitors)(c, next);
});

app.get("/health", (c) => c.json({ ok: true }));
app.route("/public/orders", publicOrders);
app.route("/public/shops", publicShops);
app.route("/public/visits", publicVisits);
app.route("/owner/orders", ownerOrders);
app.route("/owner/payments", ownerPayments);
app.route("/owner/domain", ownerDomain);
app.route("/owner/staff", ownerStaff);
app.route("/webhooks", webhooks);

app.notFound((c) => c.json({ error: "Not found" }, 404));

app.onError((err, c) => {
  if (err instanceof HTTPException) {
    return c.json({ error: err.message }, err.status);
  }
  // Only the error type: messages from libraries can contain request data.
  console.error(JSON.stringify({ event: "unhandled_error", name: err instanceof Error ? err.name : "unknown" }));
  return c.json({ error: "Something went wrong" }, 500);
});

// Once a day (wrangler.toml, [triggers]): visits older than 90 days become daily counts.
export async function dailyCleanup(env: Bindings) {
  const { data, error } = await callFunction<Record<string, number>>(env, "daily_cleanup", {});
  if (error) log("cleanup_failed", { reason: `db_${error.code ?? "unknown"}` });
  else log("cleanup_done", data);
}

export default Object.assign(app, {
  scheduled: (_event: unknown, env: Bindings, ctx: { waitUntil: (work: Promise<unknown>) => void }) => ctx.waitUntil(dailyCleanup(env)),
});
