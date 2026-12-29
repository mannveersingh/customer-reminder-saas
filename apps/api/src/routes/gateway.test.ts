// Razorpay: connecting (owner), paying (customer) and the webhook. Razorpay and the database
// are faked; what the database does with a payment is tested in supabase/tests/gateway.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../index";
import { decryptSecret, encryptSecret, keySecretContext, webhookSecretContext } from "../lib/secretBox";
import type { Bindings } from "../types";

const BUSINESS = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const GATEWAY = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ORDER_ID = "3f9a2c1b-0000-4000-8000-000000000001";
const OWNER = "11111111-1111-4111-8111-111111111111";
const KEY_ID = "rzp_live_AbCdEf123456";
const KEY_SECRET = "SuperSecretKey1234567890";
const HOOK_SECRET = "hook-secret-value";
const RZP_ORDER = "order_AAAAAAAAAAAAAA";
const PAY = "pay_AAAAAAAAAAAAAA";
const env: Bindings = {
  ALLOWED_ORIGINS: "http://localhost:5173",
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  TURNSTILE_SECRET_KEY: "x",
  PAYMENT_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
};

let logs: string[] = [];
let ip = 0;
beforeEach(() => {
  logs = [];
  vi.spyOn(console, "log").mockImplementation((line: string) => void logs.push(line));
});
afterEach(() => {
  expect(logs.join()).not.toMatch(new RegExp(`${KEY_SECRET}|${HOOK_SECRET}|sb_secret|${KEY_ID}`));
  vi.restoreAllMocks();
});

const status = { business_id: BUSINESS, connected: true, gateway_id: GATEWAY, key_hint: "rzp_live_…3456", test: false, active: false, webhook_seen_at: null };
async function sign(body: string, secret = HOOK_SECRET) {
  const bytes = (text: string) => new TextEncoder().encode(text);
  const key = await crypto.subtle.importKey("raw", bytes(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signed = new Uint8Array(await crypto.subtle.sign("HMAC", key, bytes(body)));
  return [...signed].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const dbError = (message: string) => Response.json({ code: "P0001", message }, { status: 400 });

type Fakes = { db?: Record<string, unknown>; razorpay?: (path: string, init?: RequestInit) => Response };
function fake({ db = {}, razorpay = () => Response.json({ items: [] }) }: Fakes = {}) {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const toRazorpay: { path: string; body: unknown; auth: string }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.startsWith("https://api.razorpay.com/v1")) {
      const path = url.slice("https://api.razorpay.com/v1".length);
      toRazorpay.push({ path, body: init?.body ? JSON.parse(String(init.body)) : null, auth: (init?.headers as Record<string, string>).Authorization });
      return razorpay(path, init);
    }
    if (url.endsWith("/auth/v1/user")) return Response.json({ id: OWNER });
    const name = url.split("/rpc/")[1];
    calls.push({ name, args: JSON.parse(String(init?.body)) });
    const value = name in db ? db[name] : name.startsWith("gateway_") ? status : null;
    return value instanceof Response ? value.clone() : Response.json(value);
  });
  return { calls, toRazorpay, named: (name: string) => calls.filter((c) => c.name === name) };
}

const request = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}, bindings = env) =>
  app.request(
    `https://api.example${path}`,
    {
      method,
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": `10.2.0.${++ip}`, ...headers },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    },
    bindings,
  );
const login = { Authorization: "Bearer aaa.bbb.ccc" };
const connect = (bindings = env, keys: unknown = { key_id: KEY_ID, key_secret: KEY_SECRET }) =>
  request("POST", "/owner/payments/connect", keys, login, bindings);

describe("secrets", () => {
  it("open only with the same key, shop and field, and never look the same twice", async () => {
    const box = await encryptSecret(env, KEY_SECRET, keySecretContext(BUSINESS));
    expect(box).toMatch(/^v1\.[\w-]+\.[\w-]+$/);
    expect(box).not.toContain(KEY_SECRET);
    expect(await encryptSecret(env, KEY_SECRET, keySecretContext(BUSINESS))).not.toBe(box);
    expect(await decryptSecret(env, box, keySecretContext(BUSINESS))).toBe(KEY_SECRET);
    expect(await decryptSecret(env, box, keySecretContext(ORDER_ID))).toBeNull();
    expect(await decryptSecret(env, box, webhookSecretContext(BUSINESS))).toBeNull();
    expect(await decryptSecret({ ...env, PAYMENT_ENCRYPTION_KEY: Buffer.alloc(32, 8).toString("base64") }, box, keySecretContext(BUSINESS))).toBeNull();
    const at = box.length - 6;
    const changed = box.slice(0, at) + (box[at] === "A" ? "B" : "A") + box.slice(at + 1);
    expect(await decryptSecret(env, changed, keySecretContext(BUSINESS))).toBeNull();
  });
});

describe("Payment connect karo", () => {
  it("tries the keys, saves them encrypted and never sends the Key Secret back", async () => {
    const { named, toRazorpay } = fake();
    const res = await connect();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const text = await res.text();
    const body = JSON.parse(text);
    expect(text).not.toContain(KEY_SECRET);
    expect(body).toMatchObject({ connected: true, webhook_url: `https://api.example/webhooks/razorpay/${GATEWAY}` });
    expect(body.webhook_secret).toMatch(/^[\w-]{32}$/);
    expect(toRazorpay).toEqual([{ path: "/payments?count=1", body: null, auth: `Basic ${btoa(`${KEY_ID}:${KEY_SECRET}`)}` }]);
    const { args } = named("gateway_connect")[0];
    expect(args.p_owner).toBe(OWNER);
    expect(JSON.stringify(args)).not.toMatch(new RegExp(`${KEY_SECRET}|${body.webhook_secret}`));
    expect(await decryptSecret(env, String(args.p_key_secret_enc), keySecretContext(BUSINESS))).toBe(KEY_SECRET);
    expect(await decryptSecret(env, String(args.p_webhook_secret_enc), webhookSecretContext(BUSINESS))).toBe(body.webhook_secret);

    const later = await (await request("GET", "/owner/payments", undefined, login)).json();
    expect(later).not.toHaveProperty("webhook_secret");
    expect(later).toMatchObject({ available: true, key_hint: "rzp_live_…3456" });
  });

  it.each([
    [401, 422, "kaam nahi kar rahe"],
    [503, 502, "jawab nahi aaya"],
  ])("saves nothing when Razorpay answers %d", async (answer, expected, text) => {
    const { named } = fake({ razorpay: () => Response.json({}, { status: answer }) });
    const res = await connect();
    expect(res.status).toBe(expected);
    expect(await res.text()).toContain(text);
    expect(named("gateway_connect")).toHaveLength(0);
  });

  it("refuses text that is not a key, without repeating it", async () => {
    const { toRazorpay } = fake();
    const res = await connect(env, { key_id: "abc", key_secret: `${KEY_SECRET} <x>` });
    expect(res.status).toBe(400);
    expect(await res.text()).not.toContain(KEY_SECRET);
    expect(toRazorpay).toHaveLength(0);
  });

  it.each([undefined, "", "too-short", "not base64 !!"])("is off when the encryption key is %j", async (value) => {
    const { calls } = fake();
    const bindings = { ...env, PAYMENT_ENCRYPTION_KEY: value };
    expect((await connect(bindings)).status).toBe(503);
    expect(calls).toHaveLength(0);
    expect(await (await request("GET", "/owner/payments", undefined, login, bindings)).json()).toMatchObject({ available: false });
  });

  it("needs a login for every step, and acts only on that login's shop", async () => {
    const { calls } = fake();
    for (const [method, path] of [["GET", ""], ["POST", "/connect"], ["POST", "/webhook-secret"], ["POST", "/activate"], ["POST", "/disconnect"]]) {
      expect((await request(method, `/owner/payments${path}`, method === "POST" ? {} : undefined)).status, path).toBe(401);
    }
    expect(calls).toHaveLength(0);
    await request("POST", "/owner/payments/disconnect", { p_owner: "someone-else" }, login);
    expect(calls.at(-1)).toEqual({ name: "gateway_disconnect", args: { p_owner: OWNER } });
  });
});

describe("webhook", () => {
  const event = (over: object = {}, name = "payment.captured") =>
    JSON.stringify({ event: name, payload: { payment: { entity: { id: PAY, order_id: RZP_ORDER, amount: 25000, currency: "INR", status: "captured", ...over } } } });
  const gateway = async () => ({ business_id: BUSINESS, webhook_secret_enc: await encryptSecret(env, HOOK_SECRET, webhookSecretContext(BUSINESS)) });
  const send = (body: string, signature: string, headers = {}) =>
    request("POST", `/webhooks/razorpay/${GATEWAY}`, body, { "X-Razorpay-Signature": signature, "X-Razorpay-Event-Id": "evt_1", ...headers });

  it.each(["payment.captured", "order.paid"])("%s with a good signature is passed on", async (name) => {
    const { named } = fake({ db: { gateway_for_webhook: await gateway(), gateway_confirm: { result: "duplicate" } } });
    const body = event({}, name);
    expect((await send(body, await sign(body))).status).toBe(200);
    expect(named("gateway_confirm").map((c) => c.args)).toEqual([
      { p_business_id: BUSINESS, p_event_id: "evt_1", p_gateway_order_id: RZP_ORDER, p_payment_id: PAY, p_amount_paise: 25000 },
    ]);
  });

  it("refuses a missing, wrong or old signature, and a changed body", async () => {
    const { named } = fake({ db: { gateway_for_webhook: await gateway() } });
    const body = event();
    for (const signature of ["", "00", await sign(body, "other"), "0".repeat(64)]) expect((await send(body, signature)).status).toBe(401);
    expect((await send(event({ amount: 1 }), await sign(body))).status).toBe(401);
    expect((await send(`${body} `, await sign(body))).status).toBe(401); // the exact text counts
    expect(named("gateway_confirm")).toHaveLength(0);
  });

  it("ignores other events, other currencies and unfinished payments", async () => {
    const { named } = fake({ db: { gateway_for_webhook: await gateway() } });
    for (const body of [event({}, "payment.failed"), event({ status: "authorized" }), event({ currency: "USD" }), event({ order_id: null }), "[]", "not json"]) {
      expect((await send(body, await sign(body))).status, body).toBe(200);
    }
    expect(named("gateway_confirm")).toHaveLength(0);
  });

  it("asks Razorpay to repeat the message when the database is down", async () => {
    fake({ db: { gateway_for_webhook: await gateway(), gateway_confirm: Response.json({}, { status: 500 }) } });
    const body = event();
    expect((await send(body, await sign(body))).status).toBe(503);
  });

  it("is a 404 for an unknown address", async () => {
    fake({ db: { gateway_for_webhook: null } });
    expect((await send(event(), "x")).status).toBe(404);
    expect((await request("POST", "/webhooks/razorpay/nope", "{}")).status).toBe(404);
  });

  it("isn't stopped by the visitors' limit: all shops share Razorpay's addresses", async () => {
    fake({ db: { gateway_for_webhook: await gateway(), gateway_confirm: { result: "duplicate" } } });
    const body = event();
    const headers = { "CF-Connecting-IP": "10.9.9.9" };
    let last = 0;
    for (let i = 0; i < 80; i++) last = (await send(body, await sign(body), headers)).status;
    expect(last).toBe(200);
  });
});

describe("the customer pays online", () => {
  const online = async (over: object = {}) => ({
    business_id: BUSINESS,
    business_name: "Sharma Kirana",
    code: "3F9A2C",
    key_id: KEY_ID,
    key_secret_enc: await encryptSecret(env, KEY_SECRET, keySecretContext(BUSINESS)),
    test: false,
    due_paise: 25000,
    blocked: null,
    open: [],
    ...over,
  });
  const start = () => request("POST", `/public/orders/${ORDER_ID}/online`);
  const check = () => request("POST", `/public/orders/${ORDER_ID}/online/check`);
  const captured = { id: PAY, order_id: RZP_ORDER, amount: 25000, currency: "INR", status: "captured" };

  it("starts with the amount from the database, and sends no secret", async () => {
    const { named, toRazorpay } = fake({
      db: { gateway_for_order: await online(), gateway_save_order: null },
      razorpay: () => Response.json({ id: RZP_ORDER, amount: 25000 }),
    });
    const res = await start();
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ key_id: KEY_ID, gateway_order_id: RZP_ORDER, amount_paise: 25000, shop: "Sharma Kirana", test: false });
    expect(text).not.toContain(KEY_SECRET);
    expect(toRazorpay[0]).toMatchObject({ path: "/orders", body: { amount: 25000, currency: "INR", receipt: "order-3F9A2C", payment: { capture: "automatic" } } });
    expect(named("gateway_save_order")[0].args).toMatchObject({ p_gateway_order_id: RZP_ORDER, p_amount_paise: 25000 });
  });

  it("uses an open payment again instead of making a second one", async () => {
    const { toRazorpay } = fake({ db: { gateway_for_order: await online({ open: [{ id: RZP_ORDER, amount_paise: 25000 }] }) } });
    expect(await (await start()).json()).toMatchObject({ gateway_order_id: RZP_ORDER });
    expect(toRazorpay).toHaveLength(0);
  });

  it.each([
    ["the shop has it off", dbError("gateway_off"), 409, "online_unavailable"],
    ["the order doesn't exist", dbError("order_not_found"), 404, "order_not_found"],
  ])("doesn't start when %s", async (_what, answer, expected, code) => {
    fake({ db: { gateway_for_order: answer } });
    const res = await start();
    expect(res.status).toBe(expected);
    expect(await res.json()).toMatchObject({ code });
  });

  it("doesn't start for a paid order, or when Razorpay or the key fails", async () => {
    const { toRazorpay } = fake({ db: { gateway_for_order: await online({ blocked: "already_paid" }) } });
    expect((await start()).status).toBe(409);
    expect(toRazorpay).toHaveLength(0);
    vi.mocked(globalThis.fetch).mockRestore();
    fake({ db: { gateway_for_order: await online() }, razorpay: () => Response.json({ error: { description: "secret detail" } }, { status: 400 }) });
    const res = await start();
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain("secret detail");
    vi.mocked(globalThis.fetch).mockRestore();
    fake({ db: { gateway_for_order: await online({ key_secret_enc: "v1.AAAA.BBBB" }) } });
    expect((await start()).status).toBe(503);
  });

  it("the check believes only Razorpay", async () => {
    const open = [{ id: RZP_ORDER, amount_paise: 25000 }];
    for (const item of [{ ...captured, status: "failed" }, { ...captured, status: "authorized" }, { ...captured, order_id: "order_BBBBBBBBBBBBBB" }]) {
      const { named } = fake({ db: { gateway_for_order: await online({ open }), public_order_payment: "unpaid" }, razorpay: () => Response.json({ items: [item] }) });
      expect(await (await check()).json()).toEqual({ payment: "unpaid", test_paid: false });
      expect(named("gateway_confirm")).toHaveLength(0);
      vi.mocked(globalThis.fetch).mockRestore();
    }
    const { named } = fake({
      db: { gateway_for_order: await online({ open }), gateway_confirm: { result: "duplicate" }, public_order_payment: "verified" },
      razorpay: () => Response.json({ items: [captured] }),
    });
    expect(await (await check()).json()).toEqual({ payment: "verified", test_paid: false });
    expect(named("gateway_confirm")[0].args).toMatchObject({ p_event_id: null, p_payment_id: PAY, p_amount_paise: 25000 });
  });
});

describe("emails after an online payment", () => {
  it("go to the customer and the shop", async () => {
    const order = {
      order_id: ORDER_ID, code: "3F9A2C", total_paise: 25000, items: [], created_at: "", customer_name: "Ramesh", customer_phone: "9876543210", customer_address: null,
      business_name: "Sharma Kirana", business_whatsapp: null, business_upi: null, status: "new", payment_status: "paid", payment_claim: "verified", utr_last4: null,
      customer_email: "buyer@example.com", owner_email: "owner@example.com", slug: "sharma", paid_online: true, online_payment: "live",
    };
    const mails: { to: { email_address: { address: string } }[]; subject: string }[] = [];
    const body = JSON.stringify({ event: "order.paid", payload: { payment: { entity: { id: PAY, order_id: RZP_ORDER, amount: 25000, currency: "INR", status: "captured" } } } });
    const hook = { business_id: BUSINESS, webhook_secret_enc: await encryptSecret(env, HOOK_SECRET, webhookSecretContext(BUSINESS)) };
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes("zoho")) {
        mails.push(JSON.parse(String(init?.body)));
        return Response.json({}, { status: 201 });
      }
      const answers: Record<string, unknown> = { gateway_for_webhook: hook, gateway_confirm: { result: "paid", order_id: ORDER_ID }, order_for_email: order, begin_notification: { id: "1" } };
      return Response.json(answers[url.split("/rpc/")[1]] ?? null);
    });
    const work: Promise<unknown>[] = [];
    const res = await app.request(
      `/webhooks/razorpay/${GATEWAY}`,
      { method: "POST", body, headers: { "X-Razorpay-Signature": await sign(body) } },
      { ...env, ZEPTOMAIL_API_KEY: "k", EMAIL_FROM: "a@b.in" },
      { waitUntil: (p: Promise<unknown>) => void work.push(p), passThroughOnException() {}, props: {} } as never,
    );
    await Promise.all(work);
    expect(res.status).toBe(200);
    expect(mails.map((m) => m.to[0].email_address.address)).toEqual(["buyer@example.com", "owner@example.com"]);
    expect(mails.map((m) => m.subject)).toEqual([expect.stringContaining("payment mil gaya"), expect.stringContaining("payment aa gaya")]);
  });
});

it("sitemap links are links only", async () => {
  fake({ db: { sitemap_shops: ["demo-kirana"] } });
  expect(await (await request("GET", "/public/shops/sitemap")).json()).toEqual({ slugs: ["demo-kirana"] });
});
