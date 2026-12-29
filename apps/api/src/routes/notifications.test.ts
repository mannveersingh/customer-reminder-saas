// Order emails, the UTR claim and the dashboard's "tell the customer" request.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../index";
import { maskEmail, senderAddress } from "../lib/email";
import { orderEmail, type EmailKind, type EmailOrder } from "../lib/orderEmails";
import { EMAILS_PER_BUSINESS_PER_DAY, EMAILS_PER_DAY } from "../lib/notify";

const ORDER_ID = "3f9a2c1b-0000-4000-8000-000000000001";
const OWNER = "11111111-1111-4111-8111-111111111111";
const JWT = "aaa.bbb.ccc";
const env = {
  ALLOWED_ORIGINS: "http://localhost:5173",
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
  ZEPTOMAIL_API_KEY: "zepto-secret-key",
  EMAIL_FROM: "orders@example.in",
};

const saved: EmailOrder = {
  order_id: ORDER_ID,
  code: "3F9A2C",
  total_paise: 25000,
  items: [{ name: "Atta <5 kg>", unit: "bag", qty: 1, price_paise: 25000, line_paise: 25000 }],
  created_at: "2026-12-29T08:00:00Z",
  customer_name: "Ramesh",
  customer_phone: "9876543210",
  customer_address: "Lane 2",
  business_name: "Sharma Kirana",
  business_whatsapp: "9000000001",
  business_upi: "sharma@okhdfcbank",
  status: "new",
  payment_status: "pending",
  payment_claim: "unpaid",
  utr_last4: null,
  customer_email: "buyer@example.com",
  owner_email: "owner@example.com",
  slug: "sharma-kirana",
  paid_online: false,
  online_payment: null,
};

type Answers = { order?: Partial<EmailOrder> | null; zepto?: (n: number) => Response; begin?: unknown; claim?: Response };
type Sent = { to: { email_address: { address: string; name: string } }[]; subject: string; textbody: string; htmlbody: string };

let logs: string[] = [];
let ip = 0;
beforeEach(() => {
  logs = [];
  vi.spyOn(console, "log").mockImplementation((line: string) => void logs.push(line));
});
afterEach(() => vi.restoreAllMocks());

// Fake Cloudflare, Supabase and ZeptoMail. Returns what was sent to each.
function fake({ order = {}, zepto = () => Response.json({ message: "OK" }, { status: 201 }), begin = { id: "log-1" }, claim }: Answers = {}) {
  const emails: Sent[] = [];
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
    if (url.includes("siteverify")) return Response.json({ success: true });
    if (url.includes("cpaas.zoho.in")) {
      emails.push(body);
      return zepto(emails.length);
    }
    if (url.endsWith("/auth/v1/user")) {
      const token = (init?.headers as Record<string, string>).Authorization;
      return token === `Bearer ${JWT}` ? Response.json({ id: OWNER }) : Response.json({}, { status: 401 });
    }
    const name = url.split("/rpc/")[1];
    calls.push({ name, args: body });
    if (name === "order_for_email") return Response.json(order && { ...saved, ...order });
    if (name === "begin_notification") return Response.json(begin);
    if (name === "claim_order_payment") return claim ?? Response.json({ payment: "payment_claimed", changed: true });
    if (name === "public_order_payment") return Response.json("rejected");
    if (name === "finish_notification") return new Response(null, { status: 204 });
    return Response.json(saved);
  });
  return { emails, calls, named: (name: string) => calls.filter((c) => c.name === name) };
}

// Sends a request and waits for its background work, as Cloudflare does with waitUntil.
async function send(method: string, path: string, body?: unknown, { bindings = env as Record<string, string>, headers = {} } = {}) {
  const background: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => void background.push(p), passThroughOnException() {}, props: {} };
  const res = await app.request(
    path,
    {
      method,
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": `10.1.0.${++ip}`, ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    bindings,
    ctx as never,
  );
  await Promise.all(background);
  return { res, waited: background.length };
}

let phone = 0;
const placeOrder = (email?: string, bindings: Record<string, string> = env) =>
  send(
    "POST",
    "/public/orders",
    {
      slug: "sharma-kirana",
      request_id: crypto.randomUUID(),
      items: [{ product_id: "a1000000-0000-4000-8000-000000000001", qty: 1 }],
      customer: { name: "Ramesh", phone: `91234${String(++phone).padStart(5, "0")}`, address: "Lane 2", ...(email !== undefined && { email }) },
      turnstile_token: "XXXX.DUMMY.TOKEN.XXXX",
    },
    { bindings },
  );
const claimUtr = (utr: string) => send("POST", `/public/orders/${ORDER_ID}/payment`, { utr });
const tell = (event: string, token = JWT) =>
  send("POST", `/owner/orders/${ORDER_ID}/notify`, { event }, { headers: { Authorization: `Bearer ${token}` } });

describe("emails for a new order", () => {
  it("go to the owner and the customer, in the background", async () => {
    const { emails, named } = fake();
    const { res, waited } = await placeOrder(" Buyer@Example.com ");
    expect(res.status).toBe(201);
    expect(waited).toBe(1);
    expect(named("create_public_order")[0].args.p_email).toBe("buyer@example.com");
    expect(emails.map((e) => e.to[0].email_address.address)).toEqual(["owner@example.com", "buyer@example.com"]);
    const [owner, customer] = emails;
    for (const text of ["Sharma Kirana", "Atta", "₹250", "Ramesh", "98765 43210", "Lane 2", "Unpaid", `http://localhost:5173/dashboard/orders/${ORDER_ID}`]) {
      expect(owner.subject + owner.textbody).toContain(text);
    }
    for (const text of ["Dukaan jald confirm karegi", "₹250", "wa.me/919000000001", "sharma@okhdfcbank"]) expect(customer.textbody).toContain(text);
    expect(customer.textbody).not.toContain("owner@example.com");
    expect(owner.htmlbody).toContain("Atta &#60;5 kg&#62;"); // names can't add HTML
    expect(named("finish_notification").map((c) => c.args.p_sent)).toEqual([true, true]);
    expect(await res.text()).not.toMatch(/@example\.com/); // never in the public answer
  });

  it.each(["zepto-secret-key", " Zoho-enczapikey zepto-secret-key "])("are sent the way ZeptoMail expects (key %j)", async (key) => {
    fake();
    await placeOrder("buyer@example.com", { ...env, ZEPTOMAIL_API_KEY: key });
    const requests = vi.mocked(globalThis.fetch).mock.calls.filter(([url]) => String(url).includes("zoho"));
    expect(requests).toHaveLength(2);
    const [url, init] = requests[1];
    expect(url).toBe("https://cpaas.zoho.in/v1.1/email");
    expect(init).toMatchObject({
      method: "POST",
      headers: { Authorization: "Zoho-enczapikey zepto-secret-key", "Content-Type": "application/json", Accept: "application/json" },
    });
    expect(JSON.parse(init!.body as string)).toEqual({
      from: { address: "orders@example.in", name: "LinkifyKart" },
      to: [{ email_address: { address: "buyer@example.com", name: "Ramesh" } }],
      reply_to: [{ address: "support@linkifykart.com", name: "LinkifyKart" }],
      subject: "Sharma Kirana: aapka order #3F9A2C mil gaya",
      htmlbody: expect.stringContaining("LinkifyKart se bheja gaya"),
      textbody: expect.stringContaining("LinkifyKart se bheja gaya"),
    });
  });

  it("the customer's email is optional", async () => {
    for (const email of [undefined, ""]) {
      const { emails, named } = fake({ order: { customer_email: null } });
      expect((await placeOrder(email)).res.status).toBe(201);
      expect(named("create_public_order")[0].args).not.toHaveProperty("p_email");
      expect(emails.map((e) => e.to[0].email_address.address)).toEqual(["owner@example.com"]);
      vi.mocked(globalThis.fetch).mockRestore();
    }
    fake();
    expect((await placeOrder("not-an-email")).res.status).toBe(400);
  });

  it.each(["ZEPTOMAIL_API_KEY", "EMAIL_FROM"])("are skipped when %s is missing", async (name) => {
    const { emails, named } = fake();
    expect((await placeOrder("buyer@example.com", { ...env, [name]: "" })).res.status).toBe(201);
    expect(emails).toHaveLength(0);
    expect(named("begin_notification")).toHaveLength(0);
    expect(logs.filter((l) => l.includes("email"))).toEqual([JSON.stringify({ event: "email_not_configured" })]);
  });

  it("never fail the order: one retry, then a log line with a masked address", async () => {
    const { emails, named } = fake({ order: { customer_email: null }, zepto: () => Response.json({ message: "owner@example.com" }, { status: 500 }) });
    expect((await placeOrder()).res.status).toBe(201);
    expect(emails).toHaveLength(2);
    expect(named("finish_notification")[0].args.p_sent).toBe(false);
    const all = logs.join("\n");
    expect(all).toContain('"email_failed"');
    expect(all).toContain("o***@example.com");
    for (const secret of ["owner@example.com", "buyer@example.com", "zepto-secret-key", "sb_secret_test"]) expect(all).not.toContain(secret);
  });

  it("don't retry an answer that would be the same again", async () => {
    const { emails } = fake({ order: { customer_email: null }, zepto: () => Response.json({ code: "unauthorized" }, { status: 401 }) });
    expect((await placeOrder()).res.status).toBe(201);
    expect(emails).toHaveLength(1);
  });

  it("survive a dropped connection to ZeptoMail", async () => {
    const { emails } = fake({
      order: { customer_email: null },
      zepto: (n) => {
        if (n === 1) throw new TypeError("network down");
        return Response.json({}, { status: 201 });
      },
    });
    expect((await placeOrder()).res.status).toBe(201);
    expect(emails).toHaveLength(2);
    expect(logs.join()).toContain("email_sent");
  });

  it("stop at the daily limit, and aren't sent twice", async () => {
    let { emails, named } = fake({ begin: { skip: "limit" } });
    expect((await placeOrder("buyer@example.com")).res.status).toBe(201);
    expect(emails).toHaveLength(0);
    expect(named("begin_notification")[0].args).toMatchObject({ p_business_limit: EMAILS_PER_BUSINESS_PER_DAY, p_total_limit: EMAILS_PER_DAY });
    expect(logs.join()).toContain("daily_limit");
    vi.mocked(globalThis.fetch).mockRestore();
    ({ emails, named } = fake({ begin: { skip: "duplicate" } }));
    await placeOrder("buyer@example.com");
    expect(emails).toHaveLength(0);
  });
});

describe("UTR from the customer", () => {
  it.each([
    ["412345678901", "412345678901"],
    [" 4123 4567 8901 ", "412345678901"],
    ["sbin0n2026123456789", "SBIN0N2026123456789"],
  ])("takes %j", async (typed, stored) => {
    const { named } = fake({ order: { payment_claim: "payment_claimed", utr_last4: stored.slice(-4) } });
    const { res } = await claimUtr(typed);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ payment: "payment_claimed" });
    expect(named("claim_order_payment")[0].args).toEqual({ p_order_id: ORDER_ID, p_utr: stored });
  });

  it.each(["", "12345678901", "1".repeat(23), "4123-4567-8901", "ABCDEFGHIJKL", "<script>12345"])("refuses %j", async (typed) => {
    const { calls } = fake();
    expect((await claimUtr(typed)).res.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("emails the owner, with only the last 4 characters", async () => {
    const { emails } = fake({ order: { payment_claim: "payment_claimed", utr_last4: "8901" } });
    await claimUtr("412345678901");
    expect(emails).toHaveLength(1);
    expect(emails[0].to[0].email_address.address).toBe("owner@example.com");
    expect(emails[0].subject).toContain("payment check karo");
    expect(emails[0].textbody).toContain("₹250");
    expect(emails[0].textbody).toContain("8901");
    expect(JSON.stringify(emails[0]) + logs.join()).not.toContain("412345678901");
  });

  it("sent again after a lost reply sends no second email", async () => {
    const { emails } = fake({ claim: Response.json({ payment: "payment_claimed", changed: false }) });
    expect((await claimUtr("412345678901")).res.status).toBe(200);
    expect(emails).toHaveLength(0);
  });

  it.each([
    ["utr_used", 409, "pehle hi kisi aur order"],
    ["already_paid", 409, "mil chuka"],
    ["order_not_found", 404, "nahi mila"],
  ])("explains %s", async (code, status, text) => {
    const { emails } = fake({ claim: Response.json({ code: "P0001", message: code }, { status: 400 }) });
    const { res } = await claimUtr("412345678901");
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ code, error: expect.stringContaining(text) });
    expect(emails).toHaveLength(0);
  });

  it("limits tries per IP address", async () => {
    fake();
    const statuses = [];
    for (let i = 0; i < 11; i++) {
      const { res } = await send("POST", `/public/orders/${ORDER_ID}/payment`, { utr: "412345678901" }, { headers: { "CF-Connecting-IP": "10.8.8.8" } });
      statuses.push(res.status);
    }
    expect(statuses.at(-2)).toBe(200);
    expect(statuses.at(-1)).toBe(429);
  });

  it("shows the customer the payment state and nothing else", async () => {
    fake();
    const { res } = await send("GET", `/public/orders/${ORDER_ID}/payment`);
    expect(await res.json()).toEqual({ payment: "rejected" });
    expect((await send("GET", "/public/orders/not-an-id/payment")).res.status).toBe(404);
  });
});

describe("after the owner changes an order", () => {
  it.each([
    ["payment", { payment_claim: "verified", payment_status: "paid" }, "payment mil gaya"],
    ["status", { status: "confirmed" }, "confirm ho gaya"],
    ["status", { status: "delivered" }, "deliver ho gaya"],
    ["status", { status: "cancelled" }, "cancel ho gaya"],
  ] as const)("%s %j: the customer gets an email", async (event, order, subject) => {
    const { emails, named } = fake({ order });
    expect((await tell(event)).res.status).toBe(202);
    expect(emails.map((e) => e.to[0].email_address.address)).toEqual(["buyer@example.com"]);
    expect(emails[0].subject).toContain(subject);
    expect(named("order_for_email")[0].args.p_owner).toBe(OWNER);
  });

  it.each([
    ["payment", { payment_claim: "payment_claimed" }], // not verified yet, whatever the request says
    ["payment", { payment_claim: "rejected" }],
    ["status", { status: "new" }],
    ["status", { status: "confirmed", customer_email: null }],
    ["status", null], // another shop's order
  ] as const)("%s %j: no email", async (event, order) => {
    const { emails } = fake({ order });
    expect((await tell(event)).res.status).toBe(202);
    expect(emails).toHaveLength(0);
  });

  it("needs a login", async () => {
    const { calls } = fake();
    expect((await tell("status", "aaa.bbb.wrong")).res.status).toBe(401);
    expect((await send("POST", `/owner/orders/${ORDER_ID}/notify`, { event: "status" })).res.status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it("only the site itself may send the login token (CORS)", async () => {
    const preflight = (path: string, origin: string) =>
      send("OPTIONS", path, undefined, { headers: { Origin: origin, "Access-Control-Request-Method": "POST" } });
    const own = (await preflight(`/owner/orders/${ORDER_ID}/notify`, "http://localhost:5173")).res;
    expect(own.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
    expect(own.headers.get("access-control-allow-headers")).toContain("Authorization");
    expect((await preflight(`/owner/orders/${ORDER_ID}/notify`, "https://evil.example")).res.headers.get("access-control-allow-origin")).toBeNull();
    expect((await preflight("/public/orders", "http://localhost:5173")).res.headers.get("access-control-allow-headers")).toBe("Content-Type");
  });
});

describe("email helpers", () => {
  it("masks addresses", () => {
    expect(maskEmail("ramesh@gmail.com")).toBe("r***@gmail.com");
    expect(maskEmail("broken")).toBe("***@***");
  });

  it("reads EMAIL_FROM with and without a name", () => {
    expect(senderAddress("Orders <a@b.in>")).toBe("a@b.in");
    expect(senderAddress(" a@b.in ")).toBe("a@b.in");
  });

  it("asks for no payment on a paid order", () => {
    expect(orderEmail("order_placed_customer", { ...saved, payment_status: "paid" }, null).text).not.toContain("UPI ID");
  });
});

describe("email templates", () => {
  const KINDS: EmailKind[] = ["order_placed_owner", "order_placed_customer", "payment_claimed", "payment_verified", "payment_received_owner", "order_confirmed", "order_delivered", "order_cancelled"];
  const SITE = "https://linkifykart.com";
  const render = (kind: EmailKind, order: Partial<EmailOrder> = {}) => orderEmail(kind, { ...saved, ...order }, SITE);

  it.each(KINDS)("%s: brand, shop, items, total and footer, in HTML and in plain text", (kind) => {
    const { subject, html, text } = render(kind);
    expect(subject).toContain("Sharma Kirana");
    for (const part of ["Sharma Kirana", "#3F9A2C", "\u20B9250", "LinkifyKart se bheja gaya", "support@linkifykart.com"]) {
      expect(html).toContain(part);
      expect(text).toContain(part);
    }
    expect(html).toContain("Customer wapas, baar baar");
    expect(html).toMatch(/Saaman.*Qty.*Price/);
    // Only what email apps keep: inline styles, no scripts, no stylesheets, no remote pictures.
    expect(html).not.toMatch(/<(style|script|link|img|form)\b|\sclass=|undefined|null|NaN/i);
    expect(text).not.toMatch(/<[a-z]|undefined|null|NaN/);
  });

  it.each(KINDS)("%s: nothing that people typed can add HTML", (kind) => {
    const evil = `"><img src=x onerror=alert(1)><a href='https://evil.example'>&`;
    const { subject, html } = render(kind, {
      business_name: `Shop\r\nBcc: x@evil.example ${evil}`,
      customer_name: evil,
      customer_address: evil,
      business_upi: evil,
      code: evil,
      utr_last4: evil,
      items: [{ name: evil, unit: evil, qty: 1, price_paise: 100, line_paise: 100 }],
    });
    expect(html).not.toMatch(/<img|onerror=alert\(1\)>|href='|href="https:\/\/evil/);
    expect(html).toContain("&#60;img src=x");
    expect(subject).not.toMatch(/[\r\n]/); // no extra email headers
    // Every link goes to our site, WhatsApp or the support address.
    for (const [, href] of html.matchAll(/href="([^"]*)"/g)) expect(href).toMatch(/^(https:\/\/linkifykart\.com\/|https:\/\/wa\.me\/919000000001\?|mailto:support@linkifykart\.com$)/);
  });

  it.each([
    [{}, "Unpaid"],
    [{ payment_claim: "payment_claimed" }, "Payment claimed"],
    [{ payment_claim: "verified", payment_status: "paid" }, "Verified"],
    [{ payment_claim: "rejected" }, "Payment nahi mila"],
    [{ payment_status: "paid" }, "Paid"],
    [{ payment_status: "partial" }, "Part paid"],
  ] as const)("payment badge for %j: %s", (order, label) => {
    const { html, text } = render("order_confirmed", order);
    expect(html).toContain(`>${label}</span>`);
    expect(text).toContain(`Payment: ${label}.`);
  });

  it("buttons: the dashboard for the owner; pay and WhatsApp for the customer", () => {
    const owner = render("order_placed_owner").html;
    expect(owner).toContain(`href="${SITE}/dashboard/orders/${ORDER_ID}"`);
    expect(owner).toContain("Dashboard mein order dekho");
    expect(owner).not.toContain("wa.me");
    const customer = render("order_placed_customer").html;
    expect(customer).toContain(`href="${SITE}/s/sharma-kirana?order=${ORDER_ID}"`);
    expect(customer).toContain("UPI se pay karo");
    expect(customer).toContain("WhatsApp par dukaan se baat karo");
    expect(customer).not.toContain("/dashboard/");
  });

  it.each([
    [{ payment_status: "paid" }],
    [{ payment_claim: "payment_claimed" }],
    [{ status: "cancelled" }],
    [{ business_upi: null }],
  ] as const)("no pay button when there is nothing to pay: %j", (order) => {
    expect(render("order_placed_customer", order).html).not.toContain("UPI se pay karo");
  });
});

describe("the order page from the email's pay button", () => {
  it("gets the order and the UPI link, and no personal data", async () => {
    const { named } = fake({ order: { utr_last4: "8901" } });
    const { res } = await send("GET", `/public/orders/${ORDER_ID}`);
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(JSON.parse(body)).toEqual({
      order: { id: ORDER_ID, code: "3F9A2C", total_paise: 25000, items: saved.items, created_at: saved.created_at },
      upi_url: "upi://pay?pa=sharma@okhdfcbank&pn=Sharma%20Kirana&am=250.00&cu=INR&tn=Order%203F9A2C",
      shop: { name: "Sharma Kirana", upi_id: "sharma@okhdfcbank" },
    });
    for (const secret of ["Ramesh", "9876543210", "Lane 2", "example.com", "8901"]) expect(body).not.toContain(secret);
    expect(named("order_for_email")).toHaveLength(1);
  });

  it("is a 404 for an unknown order", async () => {
    fake({ order: null });
    expect((await send("GET", `/public/orders/${ORDER_ID}`)).res.status).toBe(404);
    expect((await send("GET", "/public/orders/not-an-id")).res.status).toBe(404);
  });
});
