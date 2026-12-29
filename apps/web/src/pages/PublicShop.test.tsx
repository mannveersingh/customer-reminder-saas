// The success screen and the message that replaces a crashed page, rendered to HTML.
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorBoundary, PageCrash } from "../components/ErrorBoundary";
import { isLoadError, mayAutoReload, reloadPage } from "../lib/reload";
import { loadPlacedOrder, ORDER_MESSAGES, placeOrder, savedOrder, type PlacedOrder, type ShopBusiness } from "../lib/shop";
import { findProducts, percentOff, ShopAbout, ShopHeader, ShopProducts } from "../components/ShopPage";
import type { ShopProduct } from "../lib/shop";
import { OrderPlaced, OrderPlacedSimple } from "./PublicShop";

const business: ShopBusiness = { id: "b", name: "Sharma Kirana", slug: "sharma-kirana", type: "shop", whatsapp_number: "9000000001", upi_id: "sharma@okhdfcbank", is_open: true, city: null, category: null, address: null, logo_path: null, cover_path: null, opens_at: null, closes_at: null, weekly_off: null, list_in_search: true, online_payment: null, tagline: null, about: null, owner_name: null, owner_photo_path: null, theme: "green", instagram_url: null, facebook_url: null, youtube_url: null, x_url: null, maps_url: null, pincode: null, lat: null, lng: null };
const placed: PlacedOrder = {
  order: { id: "3f9a2c1b-0000-4000-8000-000000000001", code: "3F9A2C", total_paise: 56400, items: [{ name: "Atta <5 kg>", unit: "bag", qty: 2, line_paise: 56400 }], created_at: "2026-12-29T08:00:00Z" },
  upi_url: "upi://pay?pa=sharma@okhdfcbank&pn=Sharma%20Kirana&am=564.00&cu=INR&tn=Order%203F9A2C",
  whatsapp_url: "https://wa.me/919000000001?text=hi",
};
const render = (p: PlacedOrder, b = business) => renderToStaticMarkup(<OrderPlaced business={b} placed={p} onDone={() => {}} />);

let store: Map<string, string>;
beforeEach(() => {
  store = new Map();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("sessionStorage", storage);
});
afterEach(() => vi.unstubAllGlobals());

describe("success screen", () => {
  it("shows the order number, total, QR code, UPI button, UPI ID, UTR field and WhatsApp", () => {
    const html = render(placed);
    for (const part of [
      "Order #3F9A2C",
      "₹564",
      "Atta &lt;5 kg&gt;",
      'aria-label="UPI payment QR code"', // in the first render, not a separate download
      "Pay via UPI",
      "UPI app se pay karo",
      placed.upi_url!.replaceAll("&", "&amp;"),
      "sharma@okhdfcbank",
      "UPI ID copy karo",
      "UTR / transaction ID daalo",
      "Maine pay kar diya",
      "WhatsApp par dukaan ko bhejo",
      "Paisa seedha dukaan ke UPI mein jaata hai",
    ]) {
      expect(html).toContain(part);
    }
    expect(html).not.toMatch(/Payment mil gaya|Verified/); // never before the shop says so
  });

  it("still works for a shop without a UPI ID or WhatsApp number", () => {
    const html = render({ ...placed, upi_url: null, whatsapp_url: null }, { ...business, upi_id: null, whatsapp_number: null });
    expect(html).toContain("Order #3F9A2C");
    expect(html).toContain("online payment chalu nahi kiya");
    expect(html).not.toContain("UTR");
  });

  it("puts UPI / Card first when the shop's gateway is live", () => {
    const html = render(placed, { ...business, online_payment: "live" });
    expect(html).toContain("UPI / Card se pay karo");
    expect(html).not.toContain("Test mode");
    expect(html.indexOf("UPI / Card se pay karo")).toBeLessThan(html.indexOf("UTR"));
  });

  it("labels a test gateway and keeps the real UPI payment first", () => {
    const html = render(placed, { ...business, online_payment: "test" });
    expect(html).toContain("Test mode — asli paisa nahi aayega");
    expect(html.indexOf("UPI app se pay karo")).toBeLessThan(html.indexOf("Test mode"));
  });

  it("has a simple version for when a part of it fails", () => {
    const html = renderToStaticMarkup(<OrderPlacedSimple business={business} placed={placed} onDone={() => {}} />);
    for (const part of ["Order #3F9A2C", "₹564", "Dobara order mat karo", "sharma@okhdfcbank", "WhatsApp"]) expect(html).toContain(part);
  });
});

describe("shop profile", () => {
  it("shows what the shop filled in, and nothing for what it didn't", () => {
    const full = renderToStaticMarkup(<ShopHeader business={{ ...business, category: "Kirana store", city: "Jaipur", address: "12 Main Bazaar", tagline: "Sabse taaza", owner_name: "Ramesh", opens_at: "09:00", closes_at: "21:00", weekly_off: 0, cover_path: "b/c.jpg" }} />);
    for (const part of ["Kirana store · Jaipur", "9 am – 9 pm · Sunday band", "Sabse taaza", "Owner: Ramesh ji", "Dukaan tak ka rasta", "12%20Main%20Bazaar", 'alt="Sharma Kirana ki photo"', "wa.me/919000000001"]) expect(full).toContain(part);
    const bare = renderToStaticMarkup(<ShopHeader business={{ ...business, whatsapp_number: null }} />);
    expect(bare).toContain("Sharma Kirana");
    expect(bare).not.toMatch(/undefined|null|Time:|wa\.me|Owner|rasta/);
    expect(renderToStaticMarkup(<ShopHeader business={{ ...business, owner_name: "Ramesh ji" }} />)).not.toContain("ji ji");
  });

  it("shows only real social links, and the way to the shop", () => {
    const html = renderToStaticMarkup(
      <ShopAbout business={{ ...business, about: "1985 se", city: "Pune", pincode: "411038", lat: 18.5, lng: 73.8, instagram_url: "https://instagram.com/sharma", x_url: "javascript:alert(1)", facebook_url: "https://facebook.com.evil.com/x" }} />,
    );
    for (const part of ["1985 se", "Pune - 411038", "destination=18.5%2C73.8", 'href="https://instagram.com/sharma"', 'aria-label="Sharma Kirana ka Instagram"']) expect(html).toContain(part);
    expect(html).not.toMatch(/javascript:|evil/);
    expect(renderToStaticMarkup(<ShopAbout business={business} />)).toBe("");
  });

  it("products: crossed-out price, veg mark, few left, categories and search", () => {
    const p = (n: number, more: Partial<ShopProduct> = {}): ShopProduct => ({ id: String(n), name: `Item ${n}`, price_paise: 8000, mrp_paise: null, unit: null, image_path: null, category: null, food_type: null, few_left: false, ...more });
    const list = [p(1, { name: "Paneer Tikka", mrp_paise: 10000, category: "Snacks", food_type: "veg", few_left: true }), p(2, { category: "Dairy" }), ...[3, 4, 5, 6, 7, 8, 9].map((n) => p(n))];
    const html = renderToStaticMarkup(<ShopProducts products={list} cart={{ "2": 3 }} onQty={() => {}} />);
    for (const part of ["20% kam", "₹100</s>", 'aria-label="Veg"', "Thoda hi bacha hai", "Snacks", "Dairy", "Saaman dhundho"]) expect(html).toContain(part);
    expect(renderToStaticMarkup(<ShopProducts products={list.slice(1, 3)} cart={{}} onQty={() => {}} />)).not.toMatch(/dhundho|<s |% kam|Sab</);
    expect(findProducts(list, "tik pan", null).map((x) => x.id)).toEqual(["1"]);
    expect(findProducts(list, "", "Dairy").map((x) => x.id)).toEqual(["2"]);
    expect(percentOff({ price_paise: 100, mrp_paise: 90 })).toBe(0);
  });
});

describe("instead of a blank page", () => {
  it("shows a message with retry, and the way back to the shop or home", () => {
    const shop = renderToStaticMarkup(<MemoryRouter><PageCrash error={new Error("x")} path="/s/sharma-kirana" /></MemoryRouter>);
    for (const part of ["Kuch gadbad ho gayi", "Phir try karo", 'href="/s/sharma-kirana"']) expect(shop).toContain(part);
    expect(renderToStaticMarkup(<MemoryRouter><PageCrash error={null} path="/dashboard" /></MemoryRouter>)).toContain('href="/"');
  });

  it("the boundary shows the page, or the fallback after an error", () => {
    expect(renderToStaticMarkup(<MemoryRouter><ErrorBoundary>ok</ErrorBoundary></MemoryRouter>)).toBe("ok");
    const boundary = new ErrorBoundary({ children: "ok", fallback: "fallback" });
    boundary.state = ErrorBoundary.getDerivedStateFromError(new Error("x"));
    expect(boundary.render()).toBe("fallback");
  });

  it("reloads by itself for a missing file, but not in a loop", () => {
    expect(isLoadError(new TypeError("Failed to fetch dynamically imported module: https://a.in/x.js"))).toBe(true);
    expect(isLoadError(new TypeError("Importing a module script failed."))).toBe(true);
    expect(isLoadError(new TypeError("x is undefined"))).toBe(false);
    expect([mayAutoReload(100_000), mayAutoReload(101_000), mayAutoReload(170_000)]).toEqual([true, false, true]);
  });

  it("fetches the missing file past the browser's cache first, only from this site", async () => {
    const reload = vi.fn();
    const fetchMock = vi.fn(async () => new Response(""));
    vi.stubGlobal("window", { location: { origin: "https://a.in", reload } });
    vi.stubGlobal("fetch", fetchMock);
    await reloadPage(new TypeError("Failed to fetch dynamically imported module: https://a.in/assets/x.js"));
    expect(fetchMock).toHaveBeenCalledWith("https://a.in/assets/x.js", { cache: "reload" });
    await reloadPage(new TypeError("Failed to fetch dynamically imported module: https://evil.example/x.js"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(2);
  });
});

describe("broken data never reaches the success screen", () => {
  it.each([{}, null, { order: null }, { order: { ...placed.order, items: undefined } }, { order: { ...placed.order, items: [null] } }])("saved on the phone: %j", (bad) => {
    store.set("shop:s:placed", JSON.stringify({ at: Date.now(), placed: bad }));
    expect(savedOrder("s")).toBeNull();
  });

  it("an answer that was cut off asks to try again (the same request id, so no second order)", async () => {
    vi.stubGlobal("fetch", async () => new Response('{"order":{"id":', { status: 201 }));
    const result = await placeOrder({ slug: "s", request_id: "r", items: [], customer: { name: "", phone: "", address: "" }, turnstile_token: "t" });
    expect(result).toMatchObject({ ok: false, failure: { error: ORDER_MESSAGES.cutOff } });
  });

  it("a link from an email opens only this shop's order", async () => {
    const answer = (shop: unknown) => vi.stubGlobal("fetch", async () => Response.json({ order: placed.order, upi_url: placed.upi_url, shop }));
    answer({ name: "Sharma Kirana", upi_id: "sharma@okhdfcbank" });
    expect((await loadPlacedOrder("x", business))?.order.code).toBe("3F9A2C");
    answer({ name: "Sharma Kirana", upi_id: "thief@upi" });
    expect(await loadPlacedOrder("x", business)).toBeNull();
    answer(undefined);
    expect(await loadPlacedOrder("x", business)).toBeNull();
  });
});
