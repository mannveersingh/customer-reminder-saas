// Staff invites, visits to the shop page and the daily cleanup.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../index";

const OWNER = "11111111-1111-4111-8111-111111111111";
const SHOP = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const VISITOR = "c0000000-0000-4000-8000-000000000001";
const TOKEN = "f".repeat(64);
const env = {
  ALLOWED_ORIGINS: "http://localhost:5173,https://shop.test",
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
  ZEPTOMAIL_API_KEY: "zepto-secret-key",
  EMAIL_FROM: "orders@example.in",
};

let logs: string[] = [];
let ip = 0;
beforeEach(() => {
  logs = [];
  vi.spyOn(console, "log").mockImplementation((line: string) => void logs.push(line));
});
afterEach(() => vi.restoreAllMocks());

function fake({ invite, zepto = 201 }: { invite?: Response; zepto?: number } = {}) {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const emails: { subject: string; htmlbody: string; textbody: string; to: { email_address: { address: string } }[] }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
    if (url.includes("cpaas.zoho.in")) {
      emails.push(body);
      return Response.json({}, { status: zepto });
    }
    if (url.endsWith("/auth/v1/user")) {
      return (init?.headers as Record<string, string>).Authorization === "Bearer aaa.bbb.ccc" ? Response.json({ id: OWNER }) : Response.json({}, { status: 401 });
    }
    const name = url.split("/rpc/")[1];
    calls.push({ name, args: body });
    if (name === "create_staff_invite") return invite ?? Response.json({ token: TOKEN, business_name: "Sharma <b>Kirana</b>" });
    if (name === "daily_cleanup") return Response.json({ visits: 3, invites: 0, log: 0 });
    return new Response(null, { status: 204 });
  });
  return { calls, emails };
}

const post = (path: string, body: unknown, headers: Record<string, string> = {}, bindings: Record<string, string> = env) =>
  app.request(
    path,
    { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://shop.test", "CF-Connecting-IP": `10.1.0.${++ip}`, ...headers }, body: JSON.stringify(body) },
    bindings,
  );
const LOGIN = { Authorization: "Bearer aaa.bbb.ccc" };
const good = { business_id: SHOP, email: " Helper@Example.com ", role: "staff" };

describe("staff invites", () => {
  it("makes the link for the logged-in user, emails it, and logs neither link nor address", async () => {
    const { calls, emails } = fake();
    const res = await post("/owner/staff/invites", good, LOGIN);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ url: `https://shop.test/join#${TOKEN}`, emailed: true });
    expect(calls).toEqual([{ name: "create_staff_invite", args: { p_user: OWNER, p_business_id: SHOP, p_email: "helper@example.com", p_role: "staff" } }]);
    expect(emails[0].to[0].email_address.address).toBe("helper@example.com");
    expect(emails[0].textbody).toContain(`https://shop.test/join#${TOKEN}`);
    expect(emails[0].htmlbody).not.toContain("<b>Kirana");
    expect(logs.join()).not.toMatch(/helper@|ffff/);
    expect(logs.join()).toContain("h***@example.com");
  });

  it("still gives the owner the link when the email fails or is not set up", async () => {
    fake({ zepto: 401 });
    expect(await (await post("/owner/staff/invites", good, LOGIN)).json()).toMatchObject({ emailed: false });
    vi.restoreAllMocks();
    vi.spyOn(console, "log").mockImplementation(() => {});
    const { emails } = fake();
    const res = await app.request(
      "/owner/staff/invites",
      { method: "POST", headers: { "Content-Type": "application/json", ...LOGIN, "CF-Connecting-IP": "10.1.1.1" }, body: JSON.stringify(good) },
      { ...env, ZEPTOMAIL_API_KEY: undefined },
    );
    expect(await res.json()).toMatchObject({ emailed: false, url: expect.stringContaining("/join#") });
    expect(emails).toHaveLength(0);
  });

  it("needs a login and good input", async () => {
    const { calls } = fake();
    expect((await post("/owner/staff/invites", good)).status).toBe(401);
    expect((await post("/owner/staff/invites", good, { Authorization: "Bearer x.y.z" })).status).toBe(401);
    for (const bad of [{ ...good, role: "owner" }, { ...good, email: "x" }, { ...good, business_id: "1" }]) {
      expect((await post("/owner/staff/invites", bad, LOGIN)).status).toBe(400);
    }
    expect(calls).toHaveLength(0);
  });

  it.each([["not_owner", 403], ["staff_limit", 409], ["already_member", 409], ["own_email", 400], ["too_many_invites", 429]])("explains %s", async (message, status) => {
    const { emails } = fake({ invite: Response.json({ code: "P0001", message }, { status: 400 }) });
    const res = await post("/owner/staff/invites", good, LOGIN);
    expect(res.status).toBe(status);
    expect(((await res.json()) as { error: string }).error).not.toContain(message);
    expect(emails).toHaveLength(0);
  });
});

describe("visits", () => {
  it("passes on only the shop, the random number and the product", async () => {
    const { calls } = fake();
    expect((await post("/public/visits", { business_id: SHOP, visitor: VISITOR, ip: "1.2.3.4" }, { "User-Agent": "Phone" })).status).toBe(204);
    expect(calls).toEqual([{ name: "record_visit", args: { p_business_id: SHOP, p_visitor: VISITOR, p_product_id: null } }]);
    expect(logs).toEqual([]);
  });

  it("refuses anything else", async () => {
    const { calls } = fake();
    expect((await post("/public/visits", { business_id: SHOP, visitor: "me" })).status).toBe(400);
    expect((await post("/public/visits", { business_id: SHOP, visitor: VISITOR, x: "y".repeat(600) })).status).toBe(413);
    expect(calls).toHaveLength(0);
  });

  it("has its own limit, which doesn't stop orders from the same address", async () => {
    fake();
    const from = { "CF-Connecting-IP": "10.9.9.9" };
    const codes = [];
    for (let i = 0; i < 121; i++) codes.push((await post("/public/visits", { business_id: SHOP, visitor: VISITOR }, from)).status);
    expect(codes.slice(0, 120).every((s) => s === 204)).toBe(true);
    expect(codes[120]).toBe(429);
    expect((await app.request("/health", { headers: from }, env)).status).toBe(200);
  });
});

it("the daily job cleans up and logs only counts", async () => {
  const { calls } = fake();
  const work: Promise<unknown>[] = [];
  app.scheduled({}, env, { waitUntil: (w) => void work.push(w) });
  await Promise.all(work);
  expect(calls[0].name).toBe("daily_cleanup");
  expect(JSON.parse(logs[0])).toEqual({ event: "cleanup_done", visits: 3, invites: 0, log: 0 });
});

describe("an order from a counted visitor", () => {
  const order = { slug: "sharma-kirana", request_id: "d0000000-0000-4000-8000-000000000001", customer: { name: "Ramesh", phone: "9876543210", address: "Lane 2" }, items: [{ product_id: "e0000000-0000-4000-8000-000000000001", qty: 1 }], turnstile_token: "token" };
  const send = async (visitor: unknown) => {
    const calls: { name: string; args: Record<string, unknown> }[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes("siteverify")) return Response.json({ success: true });
      const name = url.split("/rpc/")[1];
      calls.push({ name, args: JSON.parse(init!.body as string) });
      return Response.json(name === "create_public_order" ? { order_id: ORDER_ID, total_paise: 100, items: [], created_at: "2026-12-29T10:00:00Z", customer_name: "Ramesh", customer_phone: "9876543210", customer_address: "Lane 2", business_name: "Sharma Kirana", business_whatsapp: null, business_upi: null } : null);
    });
    const res = await post("/public/orders", { ...order, visitor }, { Origin: "http://localhost:5173" }, { ...env, ALLOWED_ORIGINS: "http://localhost:5173" });
    return { res, calls };
  };
  const ORDER_ID = "3f9a2c1b-0000-4000-8000-000000000001";

  it("links the visitor number to the order's customer, and only that", async () => {
    const { res, calls } = await send(VISITOR);
    expect(res.status).toBe(201);
    expect(calls.filter((c) => c.name === "link_visitor")).toEqual([{ name: "link_visitor", args: { p_order_id: ORDER_ID, p_visitor: VISITOR } }]);
  });
  it("takes the order when the number is odd or missing", async () => {
    for (const visitor of ["<script>", 5, undefined]) {
      const { res, calls } = await send(visitor);
      expect(res.status).toBe(201);
      expect(calls.some((c) => c.name === "link_visitor")).toBe(false);
      vi.restoreAllMocks();
      vi.spyOn(console, "log").mockImplementation(() => {});
    }
  });
});
