// Shops on their own domain: the owner's wizard and what the domain itself answers. Supabase, DNS,
// Cloudflare and Pages are faked; the rules in the database are tested in supabase/tests/domains.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PAGES_URL } from "../config";
import app from "../index";
import { readDomain } from "../lib/domains";
import { orderEmail, type EmailOrder } from "../lib/orderEmails";
import type { Bindings } from "../types";

const HOST = "www.rameshkirana.com";
const TARGET = "abcdefghij0123456789";
const VALUE = `${TARGET}.shops.linkifykart.com`;
const ID = "023e105f-4ecf-48ad-9ca3-1a8372d0c353";
const TOKEN = "cf-very-secret-token";
const env: Bindings = {
  ALLOWED_ORIGINS: "https://linkifykart.com",
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  TURNSTILE_SECRET_KEY: "real-secret",
  CLOUDFLARE_DOMAINS_TOKEN: TOKEN,
  CLOUDFLARE_ZONE_ID: "zone1",
};
const { CLOUDFLARE_DOMAINS_TOKEN: _t, CLOUDFLARE_ZONE_ID: _z, ...notReady } = env;

let logs: string[] = [];
beforeEach(() => {
  logs = [];
  vi.spyOn(console, "log").mockImplementation((line: string) => void logs.push(line));
});
afterEach(() => {
  expect(logs.join()).not.toMatch(/sb_secret|cf-very-secret|rameshkirana/);
  vi.restoreAllMocks();
});

const dbError = (message: string, code = "P0001") => Response.json({ code, message }, { status: 400 });
const row = (extra = {}) => ({ pro: true, hostname: HOST, target: TARGET, status: "pending", cloudflare_id: null, ...extra });
const cf = (status = "pending", ssl = "initializing") => ({ id: ID, hostname: HOST, status, ssl: { status: ssl } });
const CSP = "default-src 'self'; frame-src https://challenges.cloudflare.com; frame-ancestors 'none'";
const shell = '<html><head><title>Ramesh</title></head><body><div id="root"></div></body></html>';

type Fakes = {
  db?: Record<string, unknown>;
  dns?: Record<string, { Status: number; Answer?: { type: number; data: string }[] }>;
  cloudflare?: (method: string, path: string) => Response;
  pages?: (path: string) => Response;
};
const cname = (data: string) => ({ Status: 0, Answer: [{ type: 5, data }] });

function fake({ db = {}, dns = {}, cloudflare = () => Response.json({ success: true, result: cf() }), pages }: Fakes = {}) {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const toCloudflare: string[] = [];
  const all: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    all.push(url.href);
    if (url.hostname === "cloudflare-dns.com") {
      return Response.json(dns[`${url.searchParams.get("type")} ${url.searchParams.get("name")}`] ?? { Status: 0 });
    }
    if (url.hostname === "api.cloudflare.com") {
      expect(url.pathname).toMatch(/^\/client\/v4\/zones\/zone1\/custom_hostnames/);
      const path = url.pathname.split("custom_hostnames")[1] + url.search;
      toCloudflare.push(`${init?.method} ${path}`);
      return cloudflare(init?.method ?? "GET", path);
    }
    if (url.origin === PAGES_URL) return pages?.(url.pathname) ?? new Response(shell, { headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": CSP, "X-Frame-Options": "DENY" } });
    if (url.pathname === "/auth/v1/user") return Response.json({ id: "11111111-1111-4111-8111-111111111111" });
    if (url.hostname === "challenges.cloudflare.com") return Response.json({ success: false, "error-codes": ["invalid-input-response"] });
    if (url.pathname.startsWith("/.well-known/")) return new Response("token");
    if (url.hostname === "linkifykart.com") return new Response("our own site");
    const name = url.pathname.split("/rpc/")[1];
    const args = JSON.parse(String(init?.body));
    calls.push({ name, args });
    const value = name in db ? db[name] : name === "domain_progress" ? row({ status: args.p_status, cloudflare_id: args.p_cloudflare_id }) : name === "domain_may_start" ? true : null;
    return value instanceof Response ? value.clone() : Response.json(value);
  });
  return { calls, toCloudflare, all, named: (name: string) => calls.filter((c) => c.name === name) };
}

const login = { Authorization: "Bearer aaa.bbb.ccc" };
let ip = 0;
const send = (method: string, url: string, body?: unknown, headers: Record<string, string> = {}, bindings: Bindings = env) =>
  app.request(url, { method, headers: { "Content-Type": "application/json", "CF-Connecting-IP": `10.3.0.${++ip}`, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }, bindings);
const API = "https://api.linkifykart.com/owner/domain";
const post = (path: string, body: unknown = {}, bindings = env) => send("POST", `${API}${path}`, body, login, bindings);
type Answer = { available: boolean; pro: boolean; status: string | null; hostname: string; record: { name: string; value: string } | null; problem: string | null; error: string; code: string };
const json = async (res: Response) => (await res.json()) as Answer;

describe("what the owner types", () => {
  it.each([
    ["rameshkirana.com", "www.rameshkirana.com", "www"],
    [" HTTPS://www.RameshKirana.com/menu?x=1 ", "www.rameshkirana.com", "www"],
    ["rameshkirana.co.in", "www.rameshkirana.co.in", "www"],
    ["dukaan.rameshkirana.co.in", "dukaan.rameshkirana.co.in", "dukaan"],
    ["shop.ramesh.in.", "shop.ramesh.in", "shop"],
    ["ramesh.shop", "www.ramesh.shop", "www"],
  ])("%s", (typed, host, name) => expect(readDomain(typed)).toMatchObject({ host, name }));

  it.each(["", "ramesh", "ramesh kirana.com", "a.b.ramesh.com", "ramesh_kirana.com", "1.2.3.4", "user@ramesh.com", "localhost", "रमेश.com"])("not a domain: %s", (typed) =>
    expect(readDomain(typed)).toBeNull(),
  );
});

describe("wizard", () => {
  it("needs a login, and is off without the Cloudflare settings or before the SQL file has run", async () => {
    fake();
    expect((await send("GET", API)).status).toBe(401);
    fake({ db: { domain_status: row({ hostname: null, target: null, status: null }) } });
    expect(await json(await send("GET", API, undefined, login, notReady))).toMatchObject({ available: false });
    expect((await post("/connect", { domain: HOST }, notReady)).status).toBe(503);
    expect((await post("/check", {}, notReady)).status).toBe(503);
    fake({ db: { domain_status: dbError("Could not find the function", "PGRST202") } });
    expect(await json(await send("GET", API, undefined, login))).toMatchObject({ available: false, status: null });
  });

  it("gives one CNAME record to copy", async () => {
    const { named, toCloudflare } = fake({ db: { domain_choose: row() } });
    const res = await post("/connect", { domain: "RameshKirana.com" });
    expect(await json(res)).toMatchObject({ available: true, status: "pending", hostname: HOST, record: { name: "www", value: VALUE } });
    expect(named("domain_choose")[0].args.p_host).toBe(HOST);
    expect(toCloudflare).toEqual([]); // nothing is set up for a domain that was only typed
  });

  it.each([
    ["pro_needed", 403, /Pro plan/], ["domain_taken", 409, /kisi aur dukaan/], ["domain_blocked", 422, /mana/],
    ["domain_reserved", 422, /khareeda/], ["disconnect_first", 409, /purana domain hatao/],
  ])("explains %s", async (code, status, text) => {
    fake({ db: { domain_choose: dbError(code) } });
    const res = await post("/connect", { domain: HOST });
    expect(res.status).toBe(status);
    expect((await json(res)).error).toMatch(text);
  });

  it.each<[string, Fakes["dns"], RegExp]>([
    ["no record", { [`CNAME ${HOST}`]: { Status: 3 } }, /abhi nahi dikha/],
    ["no such domain", { [`CNAME ${HOST}`]: { Status: 3 }, "NS rameshkirana.com": { Status: 3 } }, /internet par nahi mila/],
    ["another target", { [`CNAME ${HOST}`]: cname("shops.myshopify.com.") }, /kahin aur ja raha hai: shops\.myshopify\.com/],
    ["another shop's target", { [`CNAME ${HOST}`]: cname("zzzzzzzzzzzzzzzzzzzz.shops.linkifykart.com.") }, /kahin aur/],
    ["an A record", { [`A ${HOST}`]: { Status: 0, Answer: [{ type: 1, data: "1.2.3.4" }] } }, /1\.2\.3\.4.*A record hatao/],
    ["domain typed twice", { [`CNAME ${HOST}`]: { Status: 3 }, [`CNAME ${HOST}.rameshkirana.com`]: cname(`${VALUE}.`) }, /do baar/],
    ["DNS server down", { [`CNAME ${HOST}`]: { Status: 2 } }, /check nahi ho paya/],
  ])("wrong DNS (%s): says what to do and sets nothing up", async (_, dns, text) => {
    const { named, toCloudflare } = fake({ db: { domain_status: row() }, dns });
    const res = await post("/check");
    expect(res.status).toBe(200);
    expect(await json(res)).toMatchObject({ status: "pending", problem: expect.stringMatching(text) });
    expect(toCloudflare).toEqual([]);
    expect(named("domain_progress")).toEqual([]);
  });

  it("right DNS: Cloudflare makes the certificate, and later it is live", async () => {
    const dns = { [`CNAME ${HOST}`]: cname(`${VALUE.toUpperCase()}.`) };
    const first = fake({ db: { domain_status: row() }, dns });
    expect(await json(await post("/check"))).toMatchObject({ status: "issuing", problem: null });
    expect(first.toCloudflare).toEqual(["POST "]);
    vi.restoreAllMocks();
    vi.spyOn(console, "log").mockImplementation((line: string) => void logs.push(line));
    const later = fake({ db: { domain_status: row({ status: "issuing", cloudflare_id: ID }) }, dns, cloudflare: () => Response.json({ success: true, result: cf("active", "active") }) });
    expect(await json(await post("/check"))).toMatchObject({ status: "live" });
    expect(later.toCloudflare).toEqual([`GET /${ID}`]);
    expect(later.named("domain_progress")[0].args).toMatchObject({ p_status: "live", p_cloudflare_id: ID });
  });

  it("not Pro any more, or the domain is taken: nothing is created at Cloudflare", async () => {
    for (const code of ["pro_needed", "domain_taken", "domains_full"]) {
      const { toCloudflare } = fake({ db: { domain_status: row(), domain_may_start: dbError(code) }, dns: { [`CNAME ${HOST}`]: cname(VALUE) } });
      expect((await json(await post("/check"))).code).toBe(code);
      expect(toCloudflare).toEqual([]);
      vi.restoreAllMocks();
      vi.spyOn(console, "log").mockImplementation((line: string) => void logs.push(line));
    }
  });

  it("uses a setup that is already at Cloudflare, and restarts one that timed out", async () => {
    const dns = { [`CNAME ${HOST}`]: cname(VALUE) };
    const again = fake({
      db: { domain_status: row() }, dns,
      cloudflare: (method) => (method === "POST" ? Response.json({ success: false, errors: [{ code: 1406 }] }, { status: 409 }) : Response.json({ success: true, result: [cf()] })),
    });
    expect(await json(await post("/check"))).toMatchObject({ status: "issuing" });
    expect(again.toCloudflare).toEqual(["POST ", `GET ?hostname=${HOST}`]);
    vi.restoreAllMocks();
    vi.spyOn(console, "log").mockImplementation((line: string) => void logs.push(line));
    const stuck = fake({ db: { domain_status: row({ status: "issuing", cloudflare_id: ID }) }, dns, cloudflare: () => Response.json({ success: true, result: cf("pending", "validation_timed_out") }) });
    await post("/check");
    expect(stuck.toCloudflare).toEqual([`GET /${ID}`, `PATCH /${ID}`]);
  });

  it("Cloudflare refuses: says that the owner's DNS is right", async () => {
    fake({ db: { domain_status: row() }, dns: { [`CNAME ${HOST}`]: cname(VALUE) }, cloudflare: () => Response.json({ success: false }, { status: 403 }) });
    const res = await post("/check");
    expect(res.status).toBe(502);
    expect((await json(res)).error).toMatch(/record sahi hai/);
    expect(logs.join()).toContain("cloudflare_403");
  });

  it("a live domain whose record is gone goes back to our link, but not when DNS can't be asked", async () => {
    const live = row({ status: "live", cloudflare_id: ID });
    const gone = fake({ db: { domain_status: live }, dns: { [`CNAME ${HOST}`]: { Status: 3 } } });
    expect(await json(await post("/check"))).toMatchObject({ status: "issuing", problem: expect.any(String) });
    expect(gone.named("domain_progress")[0].args.p_status).toBe("issuing");
    vi.restoreAllMocks();
    vi.spyOn(console, "log").mockImplementation((line: string) => void logs.push(line));
    const unsure = fake({ db: { domain_status: live }, dns: { [`CNAME ${HOST}`]: { Status: 2 } } });
    expect(await json(await post("/check"))).toMatchObject({ status: "live" });
    expect(unsure.named("domain_progress")).toEqual([]);
  });

  it("disconnects at Cloudflare first", async () => {
    const db = { domain_status: row({ status: "live", cloudflare_id: ID }), domain_disconnect: row({ hostname: null, target: null, status: null }) };
    const down = fake({ db, cloudflare: () => Response.json({}, { status: 500 }) });
    expect((await post("/disconnect")).status).toBe(502);
    expect(down.named("domain_disconnect")).toEqual([]);
    vi.restoreAllMocks();
    vi.spyOn(console, "log").mockImplementation((line: string) => void logs.push(line));
    const fine = fake({ db, cloudflare: () => Response.json({}, { status: 404 }) }); // already gone there
    expect(await json(await post("/disconnect"))).toMatchObject({ status: null, record: null });
    expect(fine.toCloudflare).toEqual([`DELETE /${ID}`]);
  });
});

// Every test uses its own domain: answers are kept for a minute.
describe("the shop's own domain", () => {
  const get = (url: string, bindings = env) => send("GET", url, undefined, {}, bindings);
  const pro = { domain_shop: { slug: "ramesh-kirana", pro: true } };

  it("shows the shop at /, marked for the app, with the page's security rules", async () => {
    const { named, all } = fake({ db: pro });
    const res = await get("https://www.one.com/?order=1");
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(all).toContain(`${PAGES_URL}/s/ramesh-kirana`);
    expect(named("domain_shop")[0].args).toEqual({ p_host: "www.one.com" });
    expect(html).toContain('<meta name="shop-domain" content="ramesh-kirana" />');
    expect(res.headers.get("Content-Security-Policy")).toBe(CSP.replace("frame-src ", "frame-src https://linkifykart.com "));
    expect(res.headers.get("X-Frame-Options")).toBe("DENY");
    expect(res.headers.get("Strict-Transport-Security")).toBeNull();
    await get("https://www.one.com/");
    expect(named("domain_shop")).toHaveLength(1);
  });

  it("has nothing else of our site", async () => {
    const { calls } = fake({ db: pro });
    for (const path of ["/login", "/dashboard", "/owner/domain", "/webhooks/razorpay/x", "/admin", "/s/other-shop", "/health"]) {
      const res = await get(`https://www.two.com${path}`);
      expect([res.status, res.headers.get("Location")], path).toEqual([302, "/"]);
    }
    expect((await get("https://www.two.com/s/ramesh-kirana?order=5")).headers.get("Location")).toBe("/?order=5");
    expect((await get("https://www.two.com/sw.js")).status).toBe(404);
    expect((await send("POST", "https://www.two.com/owner/domain/disconnect", {}, login)).status).toBe(405);
    for (const path of ["/api/owner/domain", "/api/webhooks/razorpay/x", "/api/public/../owner/domain"]) {
      expect((await send("POST", `https://www.two.com${path}`, {}, login)).status, path).toBe(405);
    }
    expect(calls).toEqual([]);
  });

  it("orders go through the same checks on the shop's own address", async () => {
    const { calls } = fake({ db: pro });
    const order = {
      slug: "ramesh-kirana", request_id: "d0000000-0000-4000-8000-000000000001", turnstile_token: "bad",
      customer: { name: "Sita", phone: "9876543210" }, items: [{ product_id: "e0000000-0000-4000-8000-000000000001", qty: 1 }],
    };
    const res = await send("POST", "https://www.three.com/api/public/orders", order, { Origin: "https://www.three.com" });
    expect(res.status).toBe(403);
    expect((await json(res)).code).toBe("turnstile_failed");
    expect(calls).toEqual([]);
    expect(res.headers.get("Strict-Transport-Security")).toBeNull();
    expect((await send("POST", "https://www.three.com/api/public/orders", order, { Origin: "https://evil.example" })).status).toBe(403);
    expect(logs.join()).not.toContain("cors_refused");
  });

  it("robots.txt, sitemap.xml and files", async () => {
    fake({ db: pro, pages: (path) => (path === "/assets/app-1.js" ? new Response("js", { headers: { "Content-Type": "text/javascript", "Cache-Control": "public, max-age=31536000, immutable" } }) : new Response(shell, { headers: { "Content-Type": "text/html" } })) });
    expect(await (await get("https://www.four.com/robots.txt")).text()).toContain("Sitemap: https://www.four.com/sitemap.xml");
    const map = await (await get("https://www.four.com/sitemap.xml")).text();
    expect(map).toContain("<loc>https://www.four.com/</loc>");
    expect(map).not.toContain("linkifykart");
    const file = await get("https://www.four.com/assets/app-1.js");
    expect([await file.text(), file.headers.get("Cache-Control")]).toEqual(["js", "public, max-age=31536000, immutable"]);
    expect((await get("https://www.four.com/assets/old.js")).status).toBe(404);
  });

  it("plan ended: visitors go to the shop's link with us", async () => {
    fake({ db: { domain_shop: { slug: "ramesh-kirana", pro: false } } });
    expect((await get("https://www.five.com/?order=5")).headers.get("Location")).toBe("https://linkifykart.com/s/ramesh-kirana?order=5");
  });

  it("unknown domain, database down, Pages down, a page without its rules", async () => {
    fake();
    expect((await get("https://www.six.com/")).status).toBe(404);
    fake({ db: { domain_shop: dbError("x", "XX000") } });
    expect((await get("https://www.seven.com/")).status).toBe(503);
    fake({ db: pro, pages: () => new Response("", { status: 500 }) });
    expect((await get("https://www.eight.com/")).status).toBe(503);
    fake({ db: pro, pages: () => new Response(shell, { headers: { "Content-Type": "text/html" } }) });
    expect((await get("https://www.nine.com/")).status).toBe(503);
  });

  it("http goes to https; our own site is handed on; without the settings nothing changes", async () => {
    fake({ db: pro });
    expect((await get("http://www.ten.com/?a=1")).headers.get("Location")).toBe("https://www.ten.com/?a=1");
    expect(await (await get("https://linkifykart.com/")).text()).toBe("our own site");
    const { all } = fake({ db: pro });
    await get("http://www.ten.com/.well-known/acme-challenge/x"); // the certificate check: handed on as it is
    expect(all).toEqual(["http://www.ten.com/.well-known/acme-challenge/x"]);
    expect(await (await get("https://customer-reminder-api.example.workers.dev/health")).json()).toEqual({ ok: true });
    expect((await get("https://www.ten.com/", notReady)).status).toBe(404);
  });
});

describe("emails of a Pro shop", () => {
  const order = {
    order_id: "o1", code: "ABC123", total_paise: 100, created_at: "2026-12-30T00:00:00Z", items: [{ name: "Atta", unit: null, qty: 1, price_paise: 100, line_paise: 100 }],
    customer_name: "Sita", customer_phone: "9876543210", customer_address: null, business_name: "Ramesh Kirana", business_upi: "ramesh@okhdfcbank", business_whatsapp: null,
    status: "new", payment_status: "pending", payment_claim: "unpaid", utr_last4: null, customer_email: "s@example.com", owner_email: "o@example.com",
    slug: "ramesh-kirana", paid_online: false, online_payment: null,
  } as unknown as EmailOrder;

  it("customers see only the shop's name and address; the owner's emails stay ours", () => {
    const pro = { ...order, white_label: true, domain: HOST };
    const mail = orderEmail("order_placed_customer", pro, "https://linkifykart.com");
    expect(mail.html + mail.text + mail.subject).not.toMatch(/linkifykart/i);
    expect(mail.text).toContain(`https://${HOST}/?order=o1`);
    expect(orderEmail("order_placed_owner", pro, "https://linkifykart.com").html).toContain("LinkifyKart");
    expect(orderEmail("order_placed_customer", order, "https://linkifykart.com").text).toContain("https://linkifykart.com/s/ramesh-kirana?order=o1");
  });
});
