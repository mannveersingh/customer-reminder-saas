import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { strictCors } from "./middleware/cors";
import { rateLimit } from "./middleware/rateLimit";
import { securityHeaders } from "./middleware/securityHeaders";
import { ownerOrders } from "./routes/ownerOrders";
import { ownerPayments } from "./routes/ownerPayments";
import { publicOrders } from "./routes/publicOrders";
import { publicShops } from "./routes/publicShops";
import { webhooks } from "./routes/webhooks";
import type { AppEnv } from "./types";

const app = new Hono<AppEnv>();

app.use("*", securityHeaders);
app.use("*", strictCors);
// Razorpay sends the messages of all shops from a few addresses, so they have their own limit.
const visitors = rateLimit({ limit: 60, windowMs: 60_000 });
const razorpay = rateLimit({ limit: 1200, windowMs: 60_000 });
app.use("*", (c, next) => (c.req.path.startsWith("/webhooks/") ? razorpay : visitors)(c, next));

app.get("/health", (c) => c.json({ ok: true }));
app.route("/public/orders", publicOrders);
app.route("/public/shops", publicShops);
app.route("/owner/orders", ownerOrders);
app.route("/owner/payments", ownerPayments);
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

export default app;
