// The HTML that WhatsApp, Facebook and search engines get for a shop page.
import { afterEach, describe, expect, it, vi } from "vitest";
import { shopPage, sitemap, type EdgeConfig } from "./worker";

const config: EdgeConfig = { supabaseUrl: "https://db.example", anonKey: "public-key", apiUrl: "https://api.example", headers: { "Content-Security-Policy": "default-src 'self'" } };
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
