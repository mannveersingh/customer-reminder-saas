// The part of <head> that search engines, WhatsApp and Facebook read.
import { describe, expect, it } from "vitest";
import { headTags, withHead } from "./head";
import { PUBLIC_PAGES, publicHead, robotsTxt, sitemapXml, webManifest, type PublicPath } from "./meta";
import { shopDescription, shopHead, shopTitle, type ShopForHead } from "./shopHead";

export const shop: ShopForHead = {
  name: "Sharma Kirana", slug: "sharma-kirana", type: "shop", whatsapp_number: "9000000001", city: "Jaipur", category: "Kirana store",
  address: "12 Main Bazaar", logo_path: null, cover_path: null, opens_at: "09:00", closes_at: "21:00", weekly_off: 0, list_in_search: true,
  tagline: null, about: null, pincode: null, lat: null, lng: null, maps_url: null, instagram_url: null, facebook_url: null, youtube_url: null, x_url: null,
  products: [{ name: "Atta", price_paise: 28200 }, { name: "Chawal", price_paise: 6000 }],
};

describe("head tags", () => {
  it("cannot be broken out of by a shop's own words", () => {
    const evil = { ...shop, name: `"><script>alert(1)</script> $& $1`, address: "</script><script>alert(2)</script>" };
    const html = withHead("<head><!--head-->old<!--/head--></head>", shopHead(evil, "https://db.example"));
    expect(html).not.toContain("<script>alert");
    expect(html.match(/<\/script>/g)).toHaveLength(1); // only the end of the JSON-LD
    expect(html).toContain("$&#38; $1"); // "$" is not a replacement pattern
    expect(html).not.toContain("old");
  });

  it("gives every public page its own title, description and canonical address", () => {
    const heads = (Object.keys(PUBLIC_PAGES) as PublicPath[]).map(publicHead);
    expect(new Set(heads.map((h) => h.title)).size).toBe(heads.length);
    expect(new Set(heads.map((h) => h.description)).size).toBe(heads.length);
    expect(headTags(publicHead("/pricing"))).toContain('<link rel="canonical" href="https://linkifykart.com/pricing" />');
    for (const h of heads) expect(h.description.length).toBeLessThanOrEqual(170);
  });

  it("a page that search engines must skip has noindex and no canonical", () => {
    const tags = headTags({ title: "x", description: "y", path: "/s/x", noindex: true });
    expect(tags).toContain('content="noindex"');
    expect(tags).not.toContain("canonical");
  });
});

describe("shop preview", () => {
  it("has name, category, city, what they sell and WhatsApp", () => {
    expect(shopTitle(shop)).toBe("Sharma Kirana – Kirana store, Jaipur");
    expect(shopTitle({ name: "Sharma", category: null, city: null })).toBe("Sharma");
    expect(shopDescription(shop)).toBe("Atta, Chawal. Rate dekho aur ghar baithe order karo. WhatsApp par order karo!");
    expect(shopDescription({ type: "service", category: null, products: [] })).toContain("booking");
  });

  it("uses the cover, then the logo, then the brand picture", () => {
    const image = (s: Partial<ShopForHead>) => /og:image" content="([^"]+)"/.exec(headTags(shopHead({ ...shop, ...s }, "https://db.example")))?.[1];
    expect(image({ cover_path: "b/c.jpg", logo_path: "b/l.jpg" })).toBe("https://db.example/storage/v1/object/public/product-images/b/c.jpg");
    expect(image({ logo_path: "b/l.jpg" })).toMatch(/b\/l\.jpg$/);
    expect(image({})).toBe("https://linkifykart.com/og-default.png");
  });

  it("tells Google only facts, never ratings", () => {
    const data = shopHead(shop, "https://db.example").jsonLd as Record<string, any>;
    expect(data).toMatchObject({ "@type": "Store", telephone: "+919000000001", priceRange: "₹60 - ₹282", address: { addressLocality: "Jaipur" } });
    expect(data.openingHoursSpecification.dayOfWeek).toHaveLength(6);
    expect(data.openingHoursSpecification.dayOfWeek).not.toContain("Sunday");
    expect(JSON.stringify(data)).not.toMatch(/rating|review/i);
    const bare = shopHead({ ...shop, products: [], opens_at: null, city: null, address: null, whatsapp_number: null }, "https://db.example").jsonLd!;
    expect(Object.keys(bare).sort()).toEqual(["@context", "@type", "description", "name", "url"]);
  });
});

describe("shop identity for Google", () => {
  const data = (s: Partial<ShopForHead>) => shopHead({ ...shop, ...s }, "https://db.example").jsonLd as Record<string, any>;
  it("has the shop's other pages, map pin, PIN code and its own words", () => {
    const d = data({ instagram_url: "https://instagram.com/sharma", youtube_url: "https://youtube.com/@sharma", pincode: "302001", lat: 26.9, lng: 75.8, about: "1990 se." });
    expect(d.sameAs).toEqual(["https://instagram.com/sharma", "https://youtube.com/@sharma"]);
    expect(d.geo).toEqual({ "@type": "GeoCoordinates", latitude: 26.9, longitude: 75.8 });
    expect(d.address.postalCode).toBe("302001");
    expect(d.hasMap).toContain("google.com/maps");
    expect(d.description).toBe("1990 se.");
  });
  it("never passes on a link of another site", () => {
    expect(data({ x_url: "javascript:alert(1)", facebook_url: "https://facebook.com.evil.example/x" }).sameAs).toBeUndefined();
  });
});

describe("files for search engines and the home screen app", () => {
  it("lists main pages and shops, and nothing odd", () => {
    const xml = sitemapXml(["sharma-kirana", "../dashboard", "<x>"]);
    expect(xml).toContain("<loc>https://linkifykart.com/s/sharma-kirana</loc>");
    expect(xml).toContain("<loc>https://linkifykart.com/pricing</loc>");
    expect(xml).not.toMatch(/dashboard|login|<x>/);
  });

  it("robots.txt keeps private pages out and leaves shops in", () => {
    expect(robotsTxt()).toContain("Disallow: /dashboard");
    expect(robotsTxt()).not.toContain("Disallow: /s/");
    expect(robotsTxt()).toContain("Sitemap: https://linkifykart.com/sitemap.xml");
  });

  it("the manifest can be installed", () => {
    const m = webManifest("#123456");
    expect(m).toMatchObject({ name: "LinkifyKart", short_name: "LinkifyKart", start_url: "/dashboard", display: "standalone", theme_color: "#123456" });
    for (const purpose of ["any", "maskable"]) expect(m.icons.filter((i) => i.purpose === purpose).map((i) => i.sizes)).toEqual(["192x192", "512x512"]);
  });
});
