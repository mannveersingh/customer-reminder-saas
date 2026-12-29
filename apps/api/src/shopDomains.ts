import type { Context, MiddlewareHandler } from "hono";
import { PAGES_URL, SITE_HOST } from "./config";
import { domainsReady } from "./lib/domains";
import { log } from "./lib/log";
import { callFunction } from "./lib/supabase";
import type { AppEnv, Bindings } from "./types";

// A shop on its own domain. Cloudflare sends every request for www.rameshkirana.com to this Worker
// (docs/SETUP.md 4.14). It answers with the shop's page and nothing else of our site:
//   /             the shop's page, made by Pages (apps/web/src/edge/worker.ts)
//   /assets/...   the app's files
//   /api/public/  the order API below, so the page only ever talks to its own address
//   robots.txt, sitemap.xml
// The dashboard, login and the owner's API don't exist here.

type Shop = { slug: string; pro: boolean }; // domain_shop() in 0012_shop_domains.sql

const FOR_ONE_MINUTE = 60_000;
const known = new Map<string, { shop: Shop; at: number }>();

// undefined: could not ask.
async function shopOf(env: Bindings, host: string): Promise<Shop | null | undefined> {
  const saved = known.get(host);
  if (saved && Date.now() - saved.at < FOR_ONE_MINUTE) return saved.shop;
  const { data, error } = await callFunction<Shop | null>(env, "domain_shop", { p_host: host });
  if (error) {
    log("domain_lookup_failed", { reason: `db_${error.code ?? "unknown"}` });
    return saved?.shop; // better the answer of a minute ago than no shop
  }
  known.delete(host);
  if (!data || !/^[a-z0-9-]{3,50}$/.test(data.slug)) return null;
  if (known.size >= 500) known.clear();
  known.set(host, { shop: data, at: Date.now() });
  return data;
}

const isShopHost = (env: Bindings, host: string) =>
  domainsReady(env) && host.includes(".") && host !== SITE_HOST && !host.endsWith(`.${SITE_HOST}`) && !host.endsWith(".workers.dev") && !/^[\d.]+$/.test(host);

const HTML = { "Content-Type": "text/html; charset=utf-8", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" };

function notice(c: Context<AppEnv>, status: 404 | 503, title: string, text: string) {
  return c.body(
    `<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title></head>` +
      `<body style="font-family:system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1rem;font-size:1.125rem"><h1 style="font-size:1.5rem">${title}</h1><p>${text}</p></body></html>`,
    status,
    { ...HTML, "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'", ...(status === 503 && { "Retry-After": "30" }) },
  );
}

const BUSY = ["Page abhi nahi khula", "Thodi der baad page dobara kholo."] as const;

async function page(c: Context<AppEnv>, shop: Shop) {
  let res: Response;
  try {
    res = await fetch(`${PAGES_URL}/s/${shop.slug}`, { signal: AbortSignal.timeout(10_000) });
  } catch {
    return notice(c, 503, ...BUSY);
  }
  if (!res.ok || !res.headers.get("Content-Type")?.includes("text/html")) return notice(c, res.status === 404 ? 404 : 503, ...BUSY);
  // The app reads this mark and shows the shop at "/" (apps/web/src/lib/ownDomain.ts).
  const html = (await res.text()).replace("</head>", () => `<meta name="shop-domain" content="${shop.slug}" />\n  </head>`);
  const headers: Record<string, string> = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=0, must-revalidate" };
  for (const name of ["X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy", "Permissions-Policy"]) {
    const value = res.headers.get(name);
    if (value) headers[name] = value;
  }
  // Same rules as on our site, plus the security check, which runs in a frame from our site
  // because Turnstile only knows that address.
  const csp = res.headers.get("Content-Security-Policy");
  if (!csp?.includes("frame-src ")) return notice(c, 503, ...BUSY); // never without its rules
  headers["Content-Security-Policy"] = csp.replace("frame-src ", `frame-src https://${SITE_HOST} `);
  return c.body(html, 200, headers);
}

async function asset(c: Context<AppEnv>, path: string) {
  const res = await fetch(`${PAGES_URL}${path}`).catch(() => null);
  // Pages answers with the app's page for a file that isn't there.
  if (!res?.ok || res.headers.get("Content-Type")?.includes("text/html")) return c.text("Not found", 404, { "Cache-Control": "no-store" });
  return new Response(res.body, {
    headers: {
      "Content-Type": res.headers.get("Content-Type") ?? "application/octet-stream",
      "Cache-Control": res.headers.get("Cache-Control") ?? "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

// `api` is this Worker's normal app.
export const shopDomains =
  (api: (request: Request, env: Bindings, ctx?: AppEnvCtx) => Response | Promise<Response>): MiddlewareHandler<AppEnv> =>
  async (c, next) => {
    const url = new URL(c.req.url);
    const host = url.hostname;
    // A route that also catches our own site must never take it down: hand the request on.
    if (host === SITE_HOST || host === `www.${SITE_HOST}`) return fetch(c.req.raw);
    if (!isShopHost(c.env, host)) return next();

    // Cloudflare answers these itself to prove the domain for its certificate. Never in the way.
    if (url.pathname.startsWith("/.well-known/")) return fetch(c.req.raw);
    if (url.protocol === "http:") return c.redirect(`https://${host}${url.pathname}${url.search}`, 301);

    if (url.pathname.startsWith("/api/public/")) {
      const origin = c.req.header("Origin");
      if (origin && origin !== `https://${host}`) return c.json({ error: "Not allowed" }, 403);
      const headers = new Headers(c.req.raw.headers);
      headers.delete("Origin"); // same address: nothing for the CORS rules to decide
      const inner = new Request(`https://api.${SITE_HOST}${url.pathname.slice(4)}${url.search}`, {
        method: c.req.method,
        headers,
        body: c.req.method === "GET" || c.req.method === "HEAD" ? undefined : await c.req.arrayBuffer(),
      });
      const res = await api(inner, c.env, context(c));
      const own = new Response(res.body, res);
      own.headers.delete("Strict-Transport-Security"); // it would bind the shop's other subdomains too
      return own;
    }
    if (c.req.method !== "GET" && c.req.method !== "HEAD") return c.text("Not allowed", 405);
    if (/^\/assets\/[\w.-]+$/.test(url.pathname)) return asset(c, url.pathname);
    if (url.pathname !== "/" && url.pathname !== "/robots.txt" && url.pathname !== "/sitemap.xml") {
      // "/s/ramesh-kirana?order=..." and pages of our own site: this address has one page.
      return /\.\w+$/.test(url.pathname) ? c.text("Not found", 404) : c.redirect(`/${url.search}`, 302);
    }

    const shop = await shopOf(c.env, host);
    if (shop === undefined) return notice(c, 503, ...BUSY);
    if (shop === null) return notice(c, 404, "Ye dukaan nahi mili", "Is pate par abhi koi dukaan nahi hai.");
    // The Pro plan has ended: customers still reach the shop.
    if (!shop.pro) return c.redirect(`https://${SITE_HOST}/s/${shop.slug}${url.pathname === "/" ? url.search : ""}`, 302);
    if (url.pathname === "/robots.txt") return c.text(`User-agent: *\nAllow: /\n\nSitemap: https://${host}/sitemap.xml\n`);
    if (url.pathname === "/sitemap.xml") {
      return c.body(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>https://${host}/</loc></url>\n</urlset>\n`, 200, {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": "public, max-age=3600",
      });
    }
    return page(c, shop);
  };

type AppEnvCtx = Context<AppEnv>["executionCtx"];

function context(c: Context<AppEnv>): AppEnvCtx | undefined {
  try {
    return c.executionCtx;
  } catch {
    return undefined; // tests
  }
}
