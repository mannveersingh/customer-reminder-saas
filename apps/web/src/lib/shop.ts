import { formatPaise } from "./money";
import { supabase } from "./supabase";
import { must } from "./useLoad";
import { uuid } from "./uuid";
import { formatPhone } from "./validation";

// What anyone can see about a shop (the public_businesses and public_products views).
export type ShopBusiness = {
  id: string;
  name: string;
  slug: string;
  type: "shop" | "service" | "both";
  whatsapp_number: string | null;
  upi_id: string | null;
  is_open: boolean;
};
export type ShopProduct = { id: string; name: string; price_paise: number; unit: string | null; image_path: string | null };

export async function loadShop(slug: string) {
  const business = must(
    await supabase
      .from("public_businesses")
      .select("id, name, slug, type, whatsapp_number, upi_id, is_open")
      .eq("slug", slug)
      .maybeSingle(),
  ) as ShopBusiness | null;
  if (!business) return null;
  // The view only lists available products of open shops.
  const products =
    business.type === "service"
      ? []
      : (must(
          await supabase
            .from("public_products")
            .select("id, name, price_paise, unit, image_path")
            .eq("business_id", business.id)
            .order("sort_order")
            .order("name")
            .limit(500),
        ) as ShopProduct[]);
  return { business, products };
}

// ---- Kept on this phone, so a failed order or a reload never loses the cart ----

export type Cart = Record<string, number>; // product id -> quantity
export type Buyer = { name: string; phone: string; address: string };

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or blocked: the cart still works for this visit
  }
}

export const savedCart = (slug: string) => read<Cart>(`shop:${slug}:cart`, {});
export const saveCart = (slug: string, cart: Cart) => write(`shop:${slug}:cart`, cart);
export const savedBuyer = () => read<Buyer>("shop:buyer", { name: "", phone: "", address: "" });
export const saveBuyer = (buyer: Buyer) => write("shop:buyer", buyer);

// The same cart and details keep the same request id until the order goes through,
// so sending again after a lost reply can't create a second order.
export function requestIdFor(slug: string, cart: Cart, buyer: Buyer): string {
  const key = JSON.stringify([Object.entries(cart).sort(), buyer]);
  const saved = read<{ key: string; id: string } | null>(`shop:${slug}:request`, null);
  if (saved?.key === key) return saved.id;
  const id = uuid();
  write(`shop:${slug}:request`, { key, id });
  return id;
}

export type PlacedOrder = {
  order: {
    id: string;
    code: string;
    total_paise: number;
    items: { name: string; unit: string | null; qty: number; line_paise: number }[];
    created_at: string;
  };
  upi_url: string | null;
  whatsapp_url: string | null;
};

// The success screen survives a reload (e.g. after paying in the UPI app) for 3 hours.
export function savedOrder(slug: string): PlacedOrder | null {
  const saved = read<{ at: number; placed: PlacedOrder } | null>(`shop:${slug}:placed`, null);
  return saved && Date.now() - saved.at < 3 * 3_600_000 ? saved.placed : null;
}
export function saveOrder(slug: string, placed: PlacedOrder | null) {
  write(`shop:${slug}:placed`, placed && { at: Date.now(), placed });
  if (placed) write(`shop:${slug}:request`, null);
}

// ---- The order API (our Cloudflare Worker) ----

export const API_URL = import.meta.env.VITE_API_URL ?? "";

// `code` is the reason from the API, e.g. "shop_closed" or "order_limit_reached".
export type OrderFailure = { status: number; error: string; code?: string; unavailable?: string[] };

export async function placeOrder(body: {
  slug: string;
  request_id: string;
  items: { product_id: string; qty: number }[];
  customer: Buyer;
  turnstile_token: string;
}): Promise<{ ok: true; placed: PlacedOrder } | { ok: false; failure: OrderFailure }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch(`${API_URL}/public/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const json = (await res.json().catch(() => ({}))) as Partial<PlacedOrder & OrderFailure>;
    if (res.ok) return { ok: true, placed: json as PlacedOrder };
    return {
      ok: false,
      failure: {
        status: res.status,
        error: json.error ?? "Could not place the order. Please try again.",
        code: json.code,
        unavailable: json.unavailable,
      },
    };
  } catch {
    return { ok: false, failure: { status: 0, error: "Order could not be sent. Please check your internet and try again." } };
  } finally {
    clearTimeout(timer);
  }
}

// When the shop can't take online orders, the customer can still send the list on WhatsApp.
export function whatsappFallback(business: ShopBusiness, lines: { product: ShopProduct; qty: number }[], buyer: Buyer) {
  if (!business.whatsapp_number) return null;
  const text = [
    "Namaste, mujhe ye order karna hai:",
    ...lines.map((l, i) => `${i + 1}. ${l.product.name}${l.product.unit ? ` (${l.product.unit})` : ""} x ${l.qty}`),
    "",
    `Naam: ${buyer.name}`,
    ...(buyer.phone.length === 10 ? [`Phone: ${formatPhone(buyer.phone)}`] : []),
    ...(buyer.address ? [`Address: ${buyer.address}`] : []),
    `Total (approx): ${formatPaise(lines.reduce((sum, l) => sum + l.product.price_paise * l.qty, 0))}`,
  ].join("\n");
  return `https://wa.me/91${business.whatsapp_number}?text=${encodeURIComponent(text)}`;
}
