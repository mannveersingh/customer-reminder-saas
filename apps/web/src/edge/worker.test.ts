// The HTML that WhatsApp, Facebook and search engines get for a shop page.
import { afterEach, describe, expect, it, vi } from "vitest";
import { securityCheckPage, shopPage, sitemap, type EdgeConfig } from "./worker";

const config: EdgeConfig = { supabaseUrl: "https://db.example", anonKey: "public-key", apiUrl: "https://api.example", siteKey: "site-key", headers: { "Content-Security-Policy": "default-src 'self'" } };
const shell = '<html><head><link rel="manifest" href="/manifest.webmanifest" /><!--head--><title>Home</title><!--/head--></head><body><div id="root"></div></body></html>';
const env = { ASSETS: { fetch: async () => new Response(shell) } };
const shop = { name: "Sharma Kirana", slug: "sharma-kirana", type: "shop", city: "Jaipur", category: null, address: null, whatsapp_number: null, logo_path: null, cover_path: "b/c.jpg", opens_at: null, closes_at: null, weekly_off: null, list_in_search: true, products: [] };
const open = (path: string) => shopPage(config, env, new URL(path, "https://linkifykart.com"));
const answer = (value: unknown, status = 200) => {
  const mock = vi.fn(async (_url: string, _init?: RequestInit) => Response.json(value, { status }));
  vi.stubGlobal("fetch", mock);
  return mock;
};
afterEach(() => vi.unstubAllGlobals());

describe("shop page HTML", () => {
  it("has the shop's name and photo, the security headers, and no app manifest", async () => {
    const asked = answer(shop);
    const res = await open("/s/sharma-kirana");
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).toContain("<title>Sharma Kirana – Jaipur</title>");
    expect(html).toContain("product-images/b/c.jpg");
    expect(html).toContain('<link rel="canonical" href="https://linkifykart.com/s/sharma-kirana" />');
    expect(html).not.toContain('rel="manifest"');
    expect(res.headers.get("Content-Security-Policy")).toBe("default-src 'self'");
    expect(JSON.parse(asked.mock.calls[0][1]!.body as string)).toEqual({ p_slug: "sharma-kirana" });
  });

  it("sends an old link on to the shop's new one, but not for ever", async () => {
    answer(shop);
    const res = await open("/s/old-name?utm=wa");
    expect(res.status).toBe(301);
    expect(res.headers.get("Location")).toBe("/s/sharma-kirana?utm=wa");
    expect(res.headers.get("Cache-Control")).toContain("max-age=3600");
    answer({ ...shop, slug: "/evil.example" }); // never anything but a shop link
    expect((await open("/s/old-name")).status).toBe(200);
  });

  it("answers 404 for a shop that isn't there, without asking about odd addresses", async () => {
    const asked = answer(null);
    expect((await open("/s/nobody")).status).toBe(404);
    expect((await open("/s/A%20B")).status).toBe(404);
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it("still opens when the database is down, and doesn't tell Google to forget the shop", async () => {
    answer({}, 500);
    const res = await open("/s/sharma-kirana");
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).toContain('<div id="root">');
    expect(html).not.toContain("noindex");
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("offline")));
    expect((await open("/s/sharma-kirana")).status).toBe(200);
  });
});

describe("a Pro shop", () => {
  const icons = shell.replace("</head>", '<link rel="icon" href="/favicon.svg" type="image/svg+xml" /><link rel="apple-touch-icon" href="/apple-touch-icon.png" /><meta name="apple-mobile-web-app-title" content="LinkifyKart" /></head>');
  const page = async (extra: object) => {
    answer({ ...shop, ...extra });
    return (await shopPage(config, { ASSETS: { fetch: async () => new Response(icons) } }, new URL("https://linkifykart.com/s/sharma-kirana"))).text();
  };

  it("has its own domain as the official address, and our name nowhere", async () => {
    for (const cover_path of ["b/c.jpg", null]) {
      const html = await page({ white_label: true, domain: "www.sharma.com", logo_path: "b/l.png", cover_path });
      expect(html).not.toMatch(/linkifykart/i);
      expect(html).toContain('<link rel="canonical" href="https://www.sharma.com/" />');
      expect(html).toContain('property="og:url" content="https://www.sharma.com/"');
      expect(html).toContain('property="og:site_name" content="Sharma Kirana"');
      expect(html).toContain('"url":"https://www.sharma.com/"');
      expect(html).toContain('<link rel="icon" href="https://db.example/storage/v1/object/public/product-images/b/l.png" />');
      expect(html).not.toContain("favicon.svg");
    }
    const bare = await page({ white_label: true, domain: null, logo_path: null, cover_path: null });
    expect(bare).not.toContain("og:image");
    expect(bare).toContain('<link rel="canonical" href="https://linkifykart.com/s/sharma-kirana" />');
  });

  it("other shops, and a database without 0012, stay as they were", async () => {
    for (const extra of [{}, { white_label: false, domain: null }]) {
      const html = await page(extra);
      expect(html).toContain('og:site_name" content="LinkifyKart"');
      expect(html).toContain("favicon.svg");
    }
    expect(await page({ white_label: true, domain: 'x.com/"><script>' })).toContain('canonical" href="https://linkifykart.com/s/sharma-kirana"');
  });
});

describe("security check for a shop's own domain", () => {
  const check = (host: string) => securityCheckPage(config, new URL(`https://linkifykart.com/security-check?for=${encodeURIComponent(host)}`));

  it("opens only inside that one domain", async () => {
    const asked = answer({ slug: "sharma-kirana", pro: true });
    const res = await check("www.sharma.com");
    const csp = res.headers.get("Content-Security-Policy")!;
    expect(csp).toMatch(/frame-ancestors https:\/\/www\.sharma\.com$/);
    expect(csp).not.toContain("unsafe");
    expect(await res.text()).toContain('data-shop="https://www.sharma.com" data-sitekey="site-key"');
    expect(JSON.parse(asked.mock.calls[0][1]!.body as string)).toEqual({ p_host: "www.sharma.com" });
  });

  it("not for unknown domains, ended plans, odd values, or when nobody can be asked", async () => {
    for (const [value, status, code] of [[null, 200, 404], [{ slug: "x", pro: false }, 200, 404], [{}, 500, 503]] as const) {
      answer(value, status);
      const res = await check("www.sharma.com");
      expect([res.status, await res.text()]).toEqual([code, ""]);
      expect(res.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    }
    const asked = answer({ slug: "x", pro: true });
    for (const odd of ["", "localhost", "www.x.com; script-src *", 'www.x.com"><b>', "WWW.X.COM", "www.x.com:80", "https://www.x.com"]) expect((await check(odd)).status, odd).toBe(404);
    expect(asked).not.toHaveBeenCalled();
  });
});

describe("sitemap.xml", () => {
  it("lists shops, or only the main pages when the API is down", async () => {
    answer({ slugs: ["sharma-kirana", 5] });
    expect(await (await sitemap(config)).text()).toContain("/s/sharma-kirana");
    answer({}, 500);
    const res = await sitemap(config);
    expect(res.headers.get("Cache-Control")).toContain("max-age=60");
    expect(await res.text()).toContain("https://linkifykart.com/pricing");
  });
});
