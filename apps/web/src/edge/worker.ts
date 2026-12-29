// Runs on Cloudflare Pages (as _worker.js, built by vite.config.ts) for two kinds of address
// only: shop pages and sitemap.xml. See _routes.json. Everything else is plain files.
//
// WhatsApp, Facebook and most crawlers don't run JavaScript, so a shop's name and photo must be
// in the HTML itself. Everybody gets the same HTML, people and crawlers alike. The shop's facts
// come from public_shop(), the same public function that the shop page uses, with the same
// public key. No secrets here.
import { APP_NAME } from "../config";
import { withHead } from "../lib/head";
import { sitemapXml } from "../lib/meta";
import { shopHead, type ShopForHead } from "../lib/shopHead";

export type EdgeConfig = {
  supabaseUrl: string;
  anonKey: string;
  apiUrl: string;
  headers: Record<string, string>; // the security headers of /s/* from public/_headers
};
export type EdgeEnv = { ASSETS: { fetch: (request: Request) => Promise<Response> } };

// Short: a slow database must not keep a customer waiting for the shop page.
const TIMEOUT = 2500;

// undefined: could not ask. null: there is no such shop.
async function loadShop(config: EdgeConfig, slug: string): Promise<ShopForHead | null | undefined> {
  try {
    const res = await fetch(`${config.supabaseUrl}/rest/v1/rpc/public_shop`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: config.anonKey },
      body: JSON.stringify({ p_slug: slug }),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    return res.ok ? ((await res.json()) as ShopForHead | null) : undefined;
  } catch {
    return undefined;
  }
}

export async function shopPage(config: EdgeConfig, env: EdgeEnv, url: URL): Promise<Response> {
  const slug = /^\/s\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/.exec(url.pathname)?.[1];
  // A new request without the visitor's headers: "If-None-Match" would give an empty 304.
  const [shell, shop] = await Promise.all([
    env.ASSETS.fetch(new Request(new URL("/", url))),
    slug && slug.length <= 50 ? loadShop(config, slug) : null,
  ]);
  // The shop has a new link: old posters and WhatsApp messages still arrive. Kept for one hour
  // only, because the shop may change its link again, even back to this one.
  if (shop && slug && shop.slug !== slug && /^[a-z0-9-]{3,50}$/.test(shop.slug)) {
    return new Response(null, {
      status: 301,
      headers: { ...config.headers, Location: `/s/${shop.slug}${url.search}`, "Cache-Control": "public, max-age=3600" },
    });
  }
  let html = (await shell.text()).replace(/\s*<link rel="manifest"[^>]*>/, "");
  if (shop) {
    try {
      html = withHead(html, shopHead(shop, new URL(config.supabaseUrl).origin));
    } catch {
      // odd data: the page itself still works
    }
  } else {
    const path = slug ? `/s/${slug}` : "/s";
    html = withHead(html, {
      title: shop === null ? `Dukaan nahi mili | ${APP_NAME}` : APP_NAME,
      description: "Dukaan ka menu dekho aur ghar baithe order karo.",
      path,
      noindex: shop === null,
    });
  }
  return new Response(html, {
    status: shop === null ? 404 : 200, // the app then shows "Dukaan nahi mili"
    headers: { ...config.headers, "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=0, must-revalidate" },
  });
}

export async function sitemap(config: EdgeConfig): Promise<Response> {
  let slugs: string[] = [];
  let complete = false;
  try {
    const res = await fetch(`${config.apiUrl}/public/shops/sitemap`, { signal: AbortSignal.timeout(8000) });
    const body = res.ok ? ((await res.json()) as { slugs?: unknown }) : {};
    if (Array.isArray(body.slugs)) {
      slugs = body.slugs.filter((s): s is string => typeof s === "string");
      complete = true;
    }
  } catch {
    // the main pages are still listed
  }
  return new Response(sitemapXml(slugs), {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": `public, max-age=${complete ? 3600 : 60}`, "X-Content-Type-Options": "nosniff" },
  });
}

declare const __EDGE_CONFIG__: EdgeConfig;

export default {
  async fetch(request: Request, env: EdgeEnv): Promise<Response> {
    const url = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") return env.ASSETS.fetch(request);
    if (url.pathname === "/sitemap.xml") return sitemap(__EDGE_CONFIG__);
    if (url.pathname.startsWith("/s/")) return shopPage(__EDGE_CONFIG__, env, url);
    return env.ASSETS.fetch(request);
  },
};
