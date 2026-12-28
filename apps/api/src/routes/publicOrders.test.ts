import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../index";
import { orderMessage, upiAmount, upiLink, type PlacedOrder } from "../lib/orderText";
import { clientIp } from "../middleware/rateLimit";

const env = {
  ALLOWED_ORIGINS: "http://localhost:5173",
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
};

const placed: PlacedOrder = {
  order_id: "3f9a2c1b-0000-4000-8000-000000000001",
  code: "3F9A2C",
  total_paise: 56400,
  items: [
    { name: "Atta 5 kg", unit: "bag", qty: 2, price_paise: 25000, line_paise: 50000 },
    { name: "Milk", unit: null, qty: 1, price_paise: 6400, line_paise: 6400 },
  ],
  created_at: "2026-12-28T08:00:00Z",
  customer_name: "Ramesh",
  customer_phone: "9876543210",
  customer_address: "Lane 2",
  business_name: "Sharma Kirana",
  business_whatsapp: "9000000001",
  business_upi: "sharma@okhdfcbank",
};

let ipCounter = 0;
function order(body: unknown, ip = `10.0.0.${++ipCounter}`, bindings: Record<string, string> = env) {
  return app.request(
    "/public/orders",
    { method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": ip }, body: JSON.stringify(body) },
    bindings,
  );
}

let phoneCounter = 0;
function goodBody() {
  return {
    slug: "sharma-kirana",
    request_id: crypto.randomUUID(),
    items: [{ product_id: "a1000000-0000-4000-8000-000000000001", qty: 2 }],
    customer: { name: "Ramesh", phone: `98765${String(++phoneCounter).padStart(5, "0")}`, address: "Lane 2" },
    turnstile_token: "XXXX.DUMMY.TOKEN.XXXX",
  };
}

// Fake Cloudflare and Supabase answers. `turnstile`: Cloudflare's answer, or true/false.
function mockFetch(db: { status: number; body: unknown }, turnstile: boolean | Record<string, unknown> = true) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes("siteverify")) return Response.json(typeof turnstile === "boolean" ? { success: turnstile } : turnstile);
    return Response.json(db.body, { status: db.status });
  });
}
const sentToDb = (fetchMock: ReturnType<typeof mockFetch>) => {
  const call = fetchMock.mock.calls.find(([u]) => String(u).includes("/rpc/create_public_order"));
  return call ? JSON.parse(String((call[1] as RequestInit).body)) : null;
};

let logs: string[] = [];
beforeEach(() => {
  logs = [];
  vi.spyOn(console, "log").mockImplementation((line: string) => void logs.push(line));
  vi.spyOn(console, "error").mockImplementation((line: string) => void logs.push(line));
});
afterEach(() => vi.restoreAllMocks());

describe("POST /public/orders", () => {
  it("creates the order and returns pay and WhatsApp links", async () => {
    const fetchMock = mockFetch({ status: 200, body: placed });
    const body = goodBody();
    const res = await order(body);
    expect(res.status).toBe(201);
    const json = (await res.json()) as { order: { code: string; total_paise: number }; upi_url: string; whatsapp_url: string };
    expect(json.order).toMatchObject({ code: "3F9A2C", total_paise: 56400 });
    expect(json.upi_url).toBe("upi://pay?pa=sharma@okhdfcbank&pn=Sharma%20Kirana&am=564.00&cu=INR&tn=Order%203F9A2C");
    expect(json.whatsapp_url.startsWith("https://wa.me/919000000001?text=")).toBe(true);

    // Only ids and quantities are sent to the database; the service key never goes to the browser.
    const dbCall = fetchMock.mock.calls.find(([u]) => String(u).includes("/rest/v1/rpc/create_public_order"))!;
    const sent = JSON.parse(String((dbCall[1] as RequestInit).body));
    expect(sent.p_items).toEqual([{ product_id: body.items[0].product_id, qty: 2 }]);
    expect((dbCall[1] as RequestInit).headers).toMatchObject({ apikey: "sb_secret_test" });
    expect(JSON.stringify(json)).not.toContain("sb_secret");
  });

  it("ignores prices sent by the browser", async () => {
    const fetchMock = mockFetch({ status: 200, body: placed });
    const body = { ...goodBody(), items: [{ product_id: "a1000000-0000-4000-8000-000000000001", qty: 1, price_paise: 1 }] };
    expect((await order(body)).status).toBe(201);
    const dbCall = fetchMock.mock.calls.find(([u]) => String(u).includes("/rpc/"))!;
    expect(String((dbCall[1] as RequestInit).body)).not.toContain("price");
  });

  it("rejects bad input before calling anything", async () => {
    const fetchMock = mockFetch({ status: 200, body: placed });
    for (const bad of [
      { ...goodBody(), slug: "Bad Slug" },
      { ...goodBody(), slug: "ab" },
      { ...goodBody(), items: [] },
      { ...goodBody(), items: [{ product_id: "not-a-uuid", qty: 1 }] },
      { ...goodBody(), items: [{ product_id: "a1000000-0000-4000-8000-000000000001", qty: 100 }] },
      { ...goodBody(), customer: { name: "R", phone: "12345", address: "" } },
      { ...goodBody(), customer: { name: "Refund: https://bit.ly/x", phone: "9876543210", address: "" } },
      { ...goodBody(), customer: { name: " \n ", phone: "9876543210", address: "" } },
      { ...goodBody(), customer: { name: "Ramesh", phone: "9876543210", address: "a".repeat(501) } },
      { ...goodBody(), turnstile_token: "" },
    ]) {
      expect((await order(bad)).status).toBe(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses when the security check fails", async () => {
    const fetchMock = mockFetch({ status: 200, body: placed }, false);
    expect((await order(goodBody())).status).toBe(403);
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes("/rpc/"))).toBe(false);
  });

  it("refuses when no Turnstile secret is set (fails closed)", async () => {
    mockFetch({ status: 200, body: placed });
    const res = await app.request(
      "/public/orders",
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(goodBody()) },
      { ...env, TURNSTILE_SECRET_KEY: "" },
    );
    expect(res.status).toBe(403);
  });

  it("turns database rule errors into clear messages", async () => {
    const cases: [string, number, string][] = [
      ["shop_closed", 409, "closed"],
      ["shop_not_found", 404, "not found"],
      ["order_limit_reached", 409, "this month"],
      ["too_many_orders", 429, "Too many orders"],
      ["request_reused", 409, "Please try again"],
    ];
    for (const [code, status, text] of cases) {
      mockFetch({ status: 400, body: { code: "P0001", message: code, details: null } });
      const res = await order(goodBody());
      expect(res.status).toBe(status);
      expect(((await res.json()) as { error: string }).error).toContain(text);
      vi.mocked(globalThis.fetch).mockRestore();
    }
  });

  it("tells the shop page which items are unavailable", async () => {
    const gone = "a1000000-0000-4000-8000-000000000004";
    mockFetch({ status: 400, body: { code: "P0001", message: "products_unavailable", details: JSON.stringify([gone]) } });
    const res = await order(goodBody());
    expect(res.status).toBe(409);
    expect(((await res.json()) as { unavailable: string[] }).unavailable).toEqual([gone]);
  });

  it("cleans the name and address to one line before they reach the database", async () => {
    const fetchMock = mockFetch({ status: 200, body: placed });
    const body = { ...goodBody(), customer: { name: " Ramesh\nKumar\u202E", phone: "9876543210", address: "Lane 2,\r\nKothrud\t" } };
    expect((await order(body)).status).toBe(201);
    expect(sentToDb(fetchMock)).toMatchObject({ p_name: "Ramesh Kumar", p_address: "Lane 2, Kothrud" });
  });

  it("accepts names in Indian scripts", async () => {
    mockFetch({ status: 200, body: placed });
    expect((await order({ ...goodBody(), customer: { name: "राम शर्मा", phone: "9876543211" } })).status).toBe(201);
  });

  it("limits orders per phone number", async () => {
    mockFetch({ status: 200, body: placed });
    const body = goodBody();
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await order({ ...body, request_id: crypto.randomUUID() })).status);
    expect(statuses).toEqual([201, 201, 201, 201, 201, 429]);
  });

  it("counts a phone number only after the security check passes", async () => {
    const body = goodBody();
    mockFetch({ status: 200, body: placed }, false);
    for (let i = 0; i < 6; i++) expect((await order({ ...body, request_id: crypto.randomUUID() })).status).toBe(403);
    vi.mocked(globalThis.fetch).mockRestore();
    mockFetch({ status: 200, body: placed });
    expect((await order({ ...body, request_id: crypto.randomUUID() })).status).toBe(201);
  });

  it("limits orders per IP address", async () => {
    mockFetch({ status: 200, body: placed });
    const statuses = [];
    for (let i = 0; i < 21; i++) statuses.push((await order(goodBody(), "10.9.9.9")).status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(20);
    expect(statuses.at(-1)).toBe(429);
  });

  it("counts IPv6 addresses per /64 block", async () => {
    mockFetch({ status: 200, body: placed });
    const statuses = [];
    for (let i = 1; i <= 21; i++) statuses.push((await order(goodBody(), `2001:db8:77:1:${i.toString(16)}::1`)).status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(20);
    expect(statuses.at(-1)).toBe(429);
    expect((await order(goodBody(), "2001:db8:77:2::1")).status).toBe(201); // the next /64
  });

  it("never logs personal data", async () => {
    mockFetch({ status: 200, body: placed });
    const body = goodBody();
    await order(body, "203.0.113.7");
    mockFetch({ status: 400, body: { code: "23514", message: "violates check", details: `Failing row contains (${body.customer.phone})` } });
    await order(goodBody(), "203.0.113.7");
    const all = logs.join("\n");
    expect(all).toContain("order_created");
    for (const secret of [body.customer.phone, body.customer.name, body.customer.address, "203.0.113.7", "Failing row"]) {
      expect(all).not.toContain(secret);
    }
  });

  it("only allows the shop's own site (CORS)", async () => {
    const res = await app.request(
      "/public/orders",
      { method: "OPTIONS", headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "POST" } },
      env,
    );
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("order text", () => {
  it("formats UPI amounts without floating point", () => {
    expect(upiAmount(56400)).toBe("564.00");
    expect(upiAmount(5)).toBe("0.05");
    expect(upiAmount(199999)).toBe("1999.99");
  });

  it("has no UPI link without a UPI ID", () => {
    expect(upiLink({ ...placed, business_upi: null })).toBeNull();
  });

  it("writes the full order for WhatsApp", () => {
    expect(orderMessage(placed)).toBe(
      [
        "Naya order #3F9A2C",
        "Naam: Ramesh",
        "Phone: 98765 43210",
        "Address: Lane 2",
        "",
        "1. Atta 5 kg (bag) x 2 = ₹500",
        "2. Milk x 1 = ₹64",
        "",
        "Total: ₹564",
      ].join("\n"),
    );
  });
});

describe("Turnstile", () => {
  const live = { ...env, TURNSTILE_SECRET_KEY: "fake-live-secret", ALLOWED_ORIGINS: "https://shop.example.in" };

  it("accepts a token solved on our site for the order form", async () => {
    mockFetch({ status: 200, body: placed }, { success: true, hostname: "shop.example.in", action: "order" });
    expect((await order(goodBody(), undefined, live)).status).toBe(201);
  });

  it.each([
    ["on another site", { success: true, hostname: "evil.example", action: "order" }],
    ["for another form (login)", { success: true, hostname: "shop.example.in", action: "login" }],
    ["without a form name", { success: true, hostname: "shop.example.in" }],
    ["and refused by Cloudflare", { success: false, hostname: "shop.example.in", action: "order" }],
  ])("refuses a token solved %s", async (_what, answer) => {
    const fetchMock = mockFetch({ status: 200, body: placed }, answer);
    expect((await order(goodBody(), undefined, live)).status).toBe(403);
    expect(sentToDb(fetchMock)).toBeNull();
  });

  it("refuses Cloudflare's always-pass test secret on a real site", async () => {
    const fetchMock = mockFetch({ status: 200, body: placed });
    const res = await order(goodBody(), undefined, { ...env, ALLOWED_ORIGINS: "https://shop.example.in,http://localhost:5173" });
    expect(res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("rate limit keys", () => {
  it.each([
    ["203.0.113.7", "203.0.113.7"],
    ["2001:db8:abcd:12:1:2:3:4", "2001:db8:abcd:12::/64"],
    ["2001:DB8:ABCD:0012::9", "2001:db8:abcd:12::/64"],
    ["2001:db8::1", "2001:db8:0:0::/64"],
    ["::ffff:203.0.113.7", "203.0.113.7"],
    [undefined, "unknown"],
  ])("%s -> %s", (header, key) => {
    expect(clientIp(header)).toBe(key);
  });
});
