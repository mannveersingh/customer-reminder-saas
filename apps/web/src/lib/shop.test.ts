import { readdirSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { sniffImageType } from "./images";
import { paiseToInput } from "./money";
import { ORDER_LIMITS, orderCode } from "./orders";
import { PRODUCT_LIMITS, thumbPath, uploadErrorMessage } from "./products";
import { forgetRequest, requestIdFor, whatsappFallback, type ShopBusiness } from "./shop";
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
    expect(uploadErrorMessage({ message: "new row violates row-level security policy" })).toContain("photo space is full");
    expect(uploadErrorMessage({ message: "Failed to fetch" })).toContain("check your internet");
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
    is_open: true,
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
      [{ product: { id: "p", name: "Atta", price_paise: 25000, unit: "bag", image_path: null }, qty: 2 }],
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
