import { formatPaise } from "./money";
import { OWN_SHOP } from "./ownDomain";
import type { ThemeId } from "./themes";
import { supabase } from "./supabase";
import { must } from "./useLoad";
import { uuid } from "./uuid";
import { formatPhone } from "./validation";

// What anyone can see about a shop: public_shop() in 0011_shop_insights.sql. It finds
// one business by its exact link; nobody can list them all.
export type ShopBusiness = {
  id: string;
  name: string;
  slug: string;
  type: "shop" | "service" | "both";
  whatsapp_number: string | null;
  upi_id: string | null;
  is_open: boolean;
  city: string | null;
  category: string | null;
  address: string | null;
  logo_path: string | null;
  cover_path: string | null;
  opens_at: string | null; // "09:00"
  closes_at: string | null;
  weekly_off: number | null;
  list_in_search: boolean;
  online_payment: "live" | "test" | null; // the shop's own Razorpay account
  tagline: string | null;
  about: string | null;
  owner_name: string | null;
  owner_photo_path: string | null;
  theme: ThemeId;
  instagram_url: string | null;
  facebook_url: string | null;
  youtube_url: string | null;
  x_url: string | null;
  maps_url: string | null;
  pincode: string | null;
  lat: number | null;
  lng: number | null;
  // From 0012_shop_domains.sql; missing before it has run.
  white_label?: boolean; // a Pro shop: our name is not on its page
  domain?: string | null; // its own domain, if it works
};
export type ShopProduct = {
  id: string;
  name: string;
  price_paise: number;
  mrp_paise: number | null;
  unit: string | null;
  image_path: string | null;
  category: string | null;
  food_type: "veg" | "nonveg" | null;
  few_left: boolean;
};

// Null if no business has this link. Closed shops and service businesses come with no
// products; the rest with their available products (at most 500), in menu order.
export async function loadShop(slug: string) {
  const shop = must(await supabase.rpc("public_shop", { p_slug: slug })) as (ShopBusiness & { products: ShopProduct[] }) | null;
  if (!shop) return null;
  const { products, ...business } = shop;
  return { business, products };
}

// ---- Kept on this phone, so a failed order or a reload never loses the cart ----

export type Cart = Record<string, number>; // product id -> quantity
export type Buyer = { name: string; phone: string; address: string; email?: string };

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
// The shop changed its link: what this phone kept under the old one moves along.
export function moveSaved(from: string, to: string) {
  for (const part of ["cart", "placed", "request"]) {
    const value = read<unknown>(`shop:${from}:${part}`, null);
    if (value !== null && read<unknown>(`shop:${to}:${part}`, null) === null) write(`shop:${to}:${part}`, value);
    write(`shop:${from}:${part}`, null);
  }
}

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
  claimed?: boolean; // a UTR was sent from this phone
};

// The success screen needs all of this. An answer that was cut off on the way, or an old saved
// one, must never reach it.
export function isPlacedOrder(value: unknown): value is PlacedOrder {
  const order = (value as Partial<PlacedOrder> | null)?.order;
  return (
    typeof order?.id === "string" &&
    typeof order.code === "string" &&
    Number.isInteger(order.total_paise) &&
    Array.isArray(order.items) &&
    order.items.every((i) => typeof i?.name === "string" && Number.isInteger(i.qty) && Number.isInteger(i.line_paise))
  );
}

// The success screen survives a reload (e.g. after paying in the UPI app) for 3 hours. After
// sending a UTR: 2 days, so the customer can see the shop's answer and send it again.
export function savedOrder(slug: string): PlacedOrder | null {
  const saved = read<{ at: number; placed: PlacedOrder } | null>(`shop:${slug}:placed`, null);
  return saved && isPlacedOrder(saved.placed) && Date.now() - saved.at < (saved.placed.claimed ? 48 : 3) * 3_600_000 ? saved.placed : null;
}
export function saveOrder(slug: string, placed: PlacedOrder | null) {
  write(`shop:${slug}:placed`, placed && { at: Date.now(), placed });
  if (placed) forgetRequest(slug);
}

// The API refused the saved request id (it belongs to another order): use a new one.
export function forgetRequest(slug: string) {
  write(`shop:${slug}:request`, null);
}

// ---- The order API (our Cloudflare Worker) ----

// On a shop's own domain the API is on the same address.
export const API_URL = OWN_SHOP ? "/api" : (import.meta.env.VITE_API_URL ?? "");

// `code` is the reason from the API, e.g. "shop_closed", "order_limit_reached" or
// "turnstile_failed" (the security check), or "network" when no answer came back at all.
export type OrderFailure = { status: number; error: string; code?: string; unavailable?: string[] };

// Only a request that got no answer may blame the internet. A failed security check never does.
export const ORDER_MESSAGES = {
  network: "Order nahi gaya. Internet check karo aur phir try karo.",
  checkFailed: "Security check pass nahi hua. “Phir try karo” dabao.",
  // The order was saved. Trying again sends the same request id, so the same order comes back.
  cutOff: "Jawab poora nahi aaya. “Phir try karo” dabao: order do baar nahi banega.",
  server: "Order nahi ho paya. Phir try karo.",
};

export async function placeOrder(body: {
  slug: string;
  request_id: string;
  items: { product_id: string; qty: number }[];
  customer: Buyer;
  turnstile_token: string;
  visitor?: string; // visits.ts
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
    if (res.ok) {
      if (isPlacedOrder(json)) return { ok: true, placed: json };
      return { ok: false, failure: { status: res.status, error: ORDER_MESSAGES.cutOff, code: "network" } };
    }
    if (json.code === "turnstile_failed") {
      return { ok: false, failure: { status: res.status, error: ORDER_MESSAGES.checkFailed, code: json.code } };
    }
    return {
      ok: false,
      failure: {
        status: res.status,
        error: json.error ?? ORDER_MESSAGES.server,
        code: json.code,
        unavailable: json.unavailable,
      },
    };
  } catch {
    // No answer at all: offline, the connection dropped, a 20 second timeout, or the browser
    // blocked the request (for example when the API's ALLOWED_ORIGINS doesn't list this site).
    return { ok: false, failure: { status: 0, error: ORDER_MESSAGES.network, code: "network" } };
  } finally {
    clearTimeout(timer);
  }
}

// The order from the link in the customer's email, maybe on another device. Only if it is this
// shop's order: otherwise a link could show this shop's name with someone else's UPI ID.
export async function loadPlacedOrder(orderId: string, business: ShopBusiness): Promise<PlacedOrder | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch(`${API_URL}/public/orders/${encodeURIComponent(orderId)}`, { signal: controller.signal });
    if (res.status === 404) return null;
    const json: unknown = await res.json();
    if (!res.ok || !isPlacedOrder(json)) throw new Error("Order not loaded");
    const { shop } = json as { shop?: { name: string; upi_id: string | null } };
    if (shop?.name !== business.name || shop.upi_id !== business.upi_id) return null;
    const hello = encodeURIComponent(`Namaste, mera order #${json.order.code} hai.`);
    const whatsapp_url = business.whatsapp_number ? `https://wa.me/91${business.whatsapp_number}?text=${hello}` : null;
    return { order: json.order, upi_url: json.upi_url ?? null, whatsapp_url };
  } finally {
    clearTimeout(timer);
  }
}

// ---- UPI payment check: the customer sends the UTR, the shop checks and decides ----

// paid: the shop recorded the payment itself (e.g. cash). The rest: payment_claim in 0008.
export type PaymentState = "unpaid" | "payment_claimed" | "verified" | "rejected" | "paid" | "cancelled";

async function paymentRequest(orderId: string, init?: RequestInit): Promise<{ state: PaymentState } | { error: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch(`${API_URL}/public/orders/${orderId}/payment`, { ...init, signal: controller.signal });
    const json = (await res.json().catch(() => ({}))) as { payment?: PaymentState; error?: string };
    return res.ok && json.payment ? { state: json.payment } : { error: json.error ?? "Kuch gadbad hui. Phir try karo." };
  } catch {
    return { error: "Server tak nahi pahunche. Internet check karo aur phir try karo." };
  } finally {
    clearTimeout(timer);
  }
}

export const loadPaymentState = (orderId: string) => paymentRequest(orderId);

export const sendUtr = (orderId: string, utr: string) =>
  paymentRequest(orderId, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ utr }) });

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
