import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sniffImageType } from "./images";
import { paiseToInput } from "./money";
import { ORDER_LIMITS, orderCode, paymentBadge } from "./orders";
import { PRODUCT_LIMITS, thumbPath, uploadErrorMessage } from "./products";
import { forgetRequest, ORDER_MESSAGES, placeOrder, requestIdFor, savedOrder, saveOrder, sendUtr, whatsappFallback, type PlacedOrder, type ShopBusiness } from "./shop";
import { needsTurnstile } from "./turnstileScript";
import { uuid } from "./uuid";

// A tiny in-memory localStorage for these tests.
beforeEach(() => {
  const store = new Map<string, string>();
  globalThis.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: () => null,
    length: 0,
  } as Storage;
});

describe("photos", () => {
  const bytes = (...b: number[]) => new Uint8Array([...b, ...Array(12).fill(0)].slice(0, 12));
  const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

  it("knows real JPG, PNG and WebP files by their first bytes", () => {
    expect(sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffImageType(bytes(0x89, ...ascii("PNG"), 0x0d, 0x0a))).toBe("image/png");
    expect(sniffImageType(new Uint8Array([...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBP")]))).toBe("image/webp");
  });

  it("refuses SVG and other files, whatever their name says", () => {
    expect(sniffImageType(new Uint8Array(ascii("<svg xmlns="))) ).toBeNull();
    expect(sniffImageType(new Uint8Array(ascii("<?xml versi")))).toBeNull();
    expect(sniffImageType(new Uint8Array(ascii("GIF89a......")))).toBeNull();
  });

  it("explains a full photo space instead of blaming the internet", () => {
    expect(uploadErrorMessage({ message: "new row violates row-level security policy" })).toContain("photo jagah bhar gayi");
    expect(uploadErrorMessage({ message: "Failed to fetch" })).toContain("Internet check");
  });

  it("keeps the small copy next to the photo", () => {
    expect(thumbPath("b/1.webp")).toBe("b/1-thumb.webp");
    expect(thumbPath("b/1.jpg")).toBe("b/1-thumb.jpg");
  });
});

describe("shop orders", () => {
  const business: ShopBusiness = {
    id: "b",
    name: "Sharma Kirana",
    slug: "sharma-kirana",
    type: "shop",
    whatsapp_number: "9000000001",
    upi_id: null,
    is_open: true, city: null, category: null, address: null, logo_path: null, cover_path: null, opens_at: null, closes_at: null, weekly_off: null, list_in_search: true, online_payment: null,
    tagline: null, about: null, owner_name: null, owner_photo_path: null, theme: "green", instagram_url: null, facebook_url: null, youtube_url: null, x_url: null, maps_url: null, pincode: null, lat: null, lng: null,
  };

  it("sends the same request id again for the same order (no duplicate orders)", () => {
    const buyer = { name: "Ramesh", phone: "9876543210", address: "" };
    const first = requestIdFor("s", { a: 1, b: 2 }, buyer);
    expect(requestIdFor("s", { b: 2, a: 1 }, buyer)).toBe(first);
    expect(requestIdFor("s", { a: 1, b: 3 }, buyer)).not.toBe(first);
    const again = requestIdFor("s", { a: 1, b: 2 }, buyer);
    forgetRequest("s"); // the API said the id belongs to another order
    expect(requestIdFor("s", { a: 1, b: 2 }, buyer)).not.toBe(again);
  });

  it("writes a WhatsApp order when the shop can't take online orders", () => {
    const link = whatsappFallback(
      business,
      [{ product: { id: "p", name: "Atta", price_paise: 25000, unit: "bag", image_path: null, mrp_paise: null, category: null, food_type: null, few_left: false }, qty: 2 }],
      { name: "Ramesh", phone: "9876543210", address: "Lane 2" },
    )!;
    const text = new URL(link).searchParams.get("text");
    expect(link.startsWith("https://wa.me/919000000001?text=")).toBe(true);
    expect(text).toContain("1. Atta (bag) x 2");
    expect(text).toContain("Phone: 98765 43210");
    expect(text).toContain("Total (approx): ₹500");
    expect(whatsappFallback({ ...business, whatsapp_number: null }, [], { name: "", phone: "", address: "" })).toBeNull();
  });

  it("makes valid ids and short order codes", () => {
    expect(uuid()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(orderCode("3f9a2c1b-0000-4000-8000-000000000001")).toBe("3F9A2C");
    expect(paiseToInput(26050)).toBe("260.50");
    expect(paiseToInput(37800)).toBe("378");
  });
});

describe("plan limits", () => {
  it("match the database trigger", () => {
    // The newest version of enforce_plan_limit(): later migrations replace it.
    const dir = new URL("../../../../supabase/migrations/", import.meta.url);
    const sql = readdirSync(dir)
      .filter((f) => f.endsWith(".sql"))
      .sort()
      .map((f) => readFileSync(new URL(f, dir), "utf8"))
      .filter((text) => text.includes("function public.enforce_plan_limit()"))
      .at(-1)!;
    const products = sql.match(/when 'products'\s+then case v_plan when 'free' then (\d+) when 'lite' then (\d+) end/)!;
    const orders = sql.match(/when 'orders'\s+then case v_plan when 'free' then (\d+) end/)!;
    expect(PRODUCT_LIMITS).toEqual({ free: Number(products[1]), lite: Number(products[2]), pro: null });
    expect(ORDER_LIMITS).toEqual({ free: Number(orders[1]), lite: null, pro: null });
  });
});

describe("UPI payment check", () => {
  afterEach(() => vi.restoreAllMocks());

  it("shows the owner one clear badge", () => {
    const text = (payment_claim: "unpaid" | "payment_claimed" | "verified" | "rejected", payment_status: "pending" | "paid" | "partial") =>
      paymentBadge({ payment_claim, payment_status }).text;
    expect(text("unpaid", "pending")).toBe("Unpaid");
    expect(text("payment_claimed", "pending")).toBe("Payment check karo");
    expect(text("verified", "paid")).toBe("Verified");
    expect(text("rejected", "pending")).toBe("Rejected");
    expect(text("rejected", "paid")).toBe("Paid"); // paid in cash after all
  });

  it("shows the server's reason when a UTR is refused, and blames the internet only without an answer", async () => {
    const used = "Ye UTR pehle hi kisi aur order ke liye use ho chuka hai. Sahi UTR daalo.";
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ error: used, code: "utr_used" }, { status: 409 }));
    expect(await sendUtr("id", "412345678901")).toEqual({ error: used });
    fetchMock.mockResolvedValue(Response.json({ payment: "payment_claimed" }));
    expect(await sendUtr("id", "412345678901")).toEqual({ state: "payment_claimed" });
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await sendUtr("id", "412345678901")).toEqual({ error: expect.stringMatching(/internet/i) });
  });

  it("keeps the order page longer once a UTR was sent", () => {
    const placed: PlacedOrder = { order: { id: "1", code: "1", total_paise: 100, items: [], created_at: "" }, upi_url: null, whatsapp_url: null };
    const later = Date.now() + 5 * 3_600_000;
    saveOrder("a", placed);
    saveOrder("b", { ...placed, claimed: true });
    vi.spyOn(Date, "now").mockReturnValue(later);
    expect(savedOrder("a")).toBeNull();
    expect(savedOrder("b")).not.toBeNull();
  });
});

describe("security check script", () => {
  it("starts early only on pages that need it", () => {
    for (const path of ["/login", "/signup/", "/forgot-password", "/s/sharma-kirana"]) expect(needsTurnstile(path)).toBe(true);
    for (const path of ["/", "/s", "/s/", "/dashboard", "/privacy", "/signups"]) expect(needsTurnstile(path)).toBe(false);
  });
});

describe("order errors on the shop page", () => {
  afterEach(() => vi.restoreAllMocks());
  const send = () =>
    placeOrder({
      slug: "sharma-kirana",
      request_id: uuid(),
      items: [{ product_id: uuid(), qty: 1 }],
      customer: { name: "Ramesh", phone: "9876543210", address: "" },
      turnstile_token: "token-from-the-widget",
    });
  const answer = (status: number, body: unknown) => vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json(body, { status }));

  it("blames the internet only when no answer came back (offline, dropped, or blocked by CORS)", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    const result = await send();
    expect(result).toEqual({ ok: false, failure: { status: 0, error: ORDER_MESSAGES.network, code: "network" } });
    expect(ORDER_MESSAGES.network).toContain("Internet");
  });

  it("calls a failed security check a security check, never an internet problem", async () => {
    answer(403, { error: "Security check failed. Please wait for a new check and try again.", code: "turnstile_failed" });
    const result = await send();
    expect(result).toEqual({ ok: false, failure: { status: 403, error: ORDER_MESSAGES.checkFailed, code: "turnstile_failed" } });
    for (const text of [ORDER_MESSAGES.checkFailed, ORDER_MESSAGES.checkPending]) expect(text).not.toMatch(/internet/i);
  });

  it("shows the server's own message when it refused the order", async () => {
    answer(409, { error: "This shop is closed right now. Please try again later.", code: "shop_closed" });
    expect(await send()).toEqual({
      ok: false,
      failure: { status: 409, error: "This shop is closed right now. Please try again later.", code: "shop_closed", unavailable: undefined },
    });
    answer(502, {});
    const unknown = await send();
    expect(unknown.ok === false && unknown.failure.error).toBe(ORDER_MESSAGES.server);
  });

  it("sends the widget's token with the order", async () => {
    const fetchMock = answer(201, { order: {}, upi_url: null, whatsapp_url: null });
    await send();
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).turnstile_token).toBe("token-from-the-widget");
  });
});
