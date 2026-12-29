import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { log } from "../lib/log";
import { tryKeys } from "../lib/razorpay";
import { canEncrypt, encryptSecret, keySecretContext, newSecret, webhookSecretContext } from "../lib/secretBox";
import { callFunction, userId } from "../lib/supabase";
import { parseJson } from "../lib/validate";
import { createLimiter } from "../middleware/rateLimit";
import type { AppEnv } from "../types";

// "Payment connect karo" in the dashboard. Every request acts on the logged-in user's own
// business only: the business is looked up from the login, never taken from the request.
// The shop's Key Secret goes in and never comes out again. The webhook secret, which we make,
// is shown once so the owner can paste it into Razorpay.

type OwnerEnv = AppEnv & { Variables: { owner: string } };

// gateway_status() in supabase/migrations/0009_brand_product.sql
type Status = {
  business_id: string;
  connected: boolean;
  gateway_id: string | null;
  key_hint: string | null;
  test: boolean;
  active: boolean;
  webhook_seen_at: string | null;
};

const keysSchema = z.object({
  key_id: z.string().trim().regex(/^rzp_(test|live)_[A-Za-z0-9]{8,40}$/, "Key ID galat hai"),
  key_secret: z.string().trim().regex(/^[A-Za-z0-9]{10,80}$/, "Key Secret galat hai"),
});

const perOwner = createLimiter({ limit: 20, windowMs: 10 * 60_000 });
const RETRY = "Abhi nahi ho paya. Thodi der baad phir try karo.";

// What the dashboard gets. `extra` is the only place where a secret can be added.
function answer(c: Context<OwnerEnv>, s: Status, extra: { webhook_secret?: string } = {}) {
  c.header("Cache-Control", "no-store");
  return c.json({
    available: canEncrypt(c.env),
    connected: s.connected,
    key_hint: s.key_hint,
    test: s.test,
    active: s.active,
    webhook_seen_at: s.webhook_seen_at,
    webhook_url: s.gateway_id ? `${new URL(c.req.url).origin}/webhooks/razorpay/${s.gateway_id}` : null,
    ...extra,
  });
}

export const ownerPayments = new Hono<OwnerEnv>();

ownerPayments.use(
  "*",
  bodyLimit({ maxSize: 2048, onError: (c) => c.json({ error: "Request is too large." }, 413) }),
  createMiddleware<OwnerEnv>(async (c, next) => {
    const owner = await userId(c.env, c.req.header("Authorization"));
    if (!owner) return c.json({ error: "Dobara login karo." }, 401);
    const wait = c.req.method === "POST" ? perOwner(owner) : 0;
    if (wait) {
      c.header("Retry-After", String(wait));
      return c.json({ error: "Bahut baar try ho gaya. Thodi der baad phir try karo." }, 429);
    }
    c.set("owner", owner);
    await next();
  }),
);

const status = (c: Context<OwnerEnv>) => callFunction<Status | null>(c.env, "gateway_status", { p_owner: c.get("owner") });

ownerPayments.get("/", async (c) => {
  const { data, error } = await status(c);
  if (error) return c.json({ error: RETRY }, 502);
  return data ? answer(c, data) : c.json({ error: "Pehle apni dukaan banao." }, 404);
});

ownerPayments.post("/connect", async (c) => {
  if (!canEncrypt(c.env)) return c.json({ error: "Online payment abhi chalu nahi hai. Support se baat karo." }, 503);
  const input = await parseJson(c, keysSchema);
  const { data, error } = await status(c);
  if (error) return c.json({ error: RETRY }, 502);
  if (!data) return c.json({ error: "Pehle apni dukaan banao." }, 404);

  // Try the keys before saving them.
  const test = await tryKeys({ keyId: input.key_id, keySecret: input.key_secret });
  if (!test.ok) {
    log("gateway_connect_refused", { reason: test.reason });
    if (test.reason === "network") return c.json({ error: "Razorpay se jawab nahi aaya. Thodi der baad phir try karo." }, 502);
    return c.json({ error: "Ye Key ID aur Key Secret Razorpay mein kaam nahi kar rahe. Dono dobara copy karke daalo." }, 422);
  }

  const secret = newSecret();
  const saved = await callFunction<Status>(c.env, "gateway_connect", {
    p_owner: c.get("owner"),
    p_key_id: input.key_id,
    p_key_secret_enc: await encryptSecret(c.env, input.key_secret, keySecretContext(data.business_id)),
    p_webhook_secret_enc: await encryptSecret(c.env, secret, webhookSecretContext(data.business_id)),
  });
  if (saved.error) return c.json({ error: RETRY }, 502);
  log("gateway_connected", { mode: saved.data.test ? "test" : "live" });
  return answer(c, saved.data, { webhook_secret: secret });
});

// For an owner who closed the page before pasting the first one.
ownerPayments.post("/webhook-secret", async (c) => {
  if (!canEncrypt(c.env)) return c.json({ error: RETRY }, 503);
  const { data, error } = await status(c);
  if (error) return c.json({ error: RETRY }, 502);
  if (!data?.connected) return c.json({ error: "Pehle Razorpay connect karo." }, 409);
  const secret = newSecret();
  const saved = await callFunction<Status>(c.env, "gateway_new_webhook_secret", {
    p_owner: c.get("owner"),
    p_webhook_secret_enc: await encryptSecret(c.env, secret, webhookSecretContext(data.business_id)),
  });
  return saved.error ? c.json({ error: RETRY }, 502) : answer(c, saved.data, { webhook_secret: secret });
});

ownerPayments.post("/activate", async (c) => {
  const { data, error } = await callFunction<Status>(c.env, "gateway_activate", { p_owner: c.get("owner") });
  if (error) return error.message === "not_connected" ? c.json({ error: "Pehle Razorpay connect karo." }, 409) : c.json({ error: RETRY }, 502);
  log("gateway_activated");
  return answer(c, data);
});

ownerPayments.post("/disconnect", async (c) => {
  const { data, error } = await callFunction<Status | null>(c.env, "gateway_disconnect", { p_owner: c.get("owner") });
  if (error || !data) return c.json({ error: RETRY }, 502);
  log("gateway_disconnected");
  return answer(c, data);
});
