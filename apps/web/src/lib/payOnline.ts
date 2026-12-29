import { API_URL, type PaymentState } from "./shop";

// Paying online in Razorpay's own window. Card and UPI details are typed there and never reach
// us. Nothing here decides that an order is paid: our server asks Razorpay.

type Start = { key_id: string; gateway_order_id: string; amount_paise: number; shop: string; test: boolean };
export type OnlineResult = { state: PaymentState | null; testPaid: boolean; paid: boolean } | { error: string; unavailable: boolean };

type RazorpayOptions = Record<string, unknown>;
declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => { open: () => void };
  }
}

const SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";
let loading: Promise<boolean> | null = null;

export function loadRazorpay(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  loading ??= new Promise<boolean>((resolve) => {
    const script = document.createElement("script");
    const timer = setTimeout(() => done(false), 15_000);
    function done(ok: boolean) {
      clearTimeout(timer);
      if (!ok) {
        script.remove();
        loading = null; // the next tap tries again
      }
      resolve(ok);
    }
    script.src = SCRIPT;
    script.onload = () => done(Boolean(window.Razorpay));
    script.onerror = () => done(false);
    document.head.append(script);
  });
  return loading;
}

async function post<T>(path: string): Promise<{ ok: true; data: T } | { ok: false; error: string; code?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  try {
    const res = await fetch(`${API_URL}/public/orders/${path}`, { method: "POST", signal: controller.signal });
    const json = (await res.json().catch(() => ({}))) as T & { error?: string; code?: string };
    return res.ok ? { ok: true, data: json } : { ok: false, error: json.error ?? "Kuch gadbad hui. Phir try karo.", code: json.code };
  } catch {
    return { ok: false, error: "Server tak nahi pahunche. Internet check karo aur phir try karo." };
  } finally {
    clearTimeout(timer);
  }
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Asks our server, which asks Razorpay. After a payment it can take a few seconds.
export async function checkOnline(orderId: string, tries = 1): Promise<{ state: PaymentState | null; testPaid: boolean }> {
  let last: { state: PaymentState | null; testPaid: boolean } = { state: null, testPaid: false };
  for (let i = 0; i < tries; i++) {
    if (i > 0) await wait(2500);
    const res = await post<{ payment: PaymentState; test_paid: boolean }>(`${orderId}/online/check`);
    if (res.ok) last = { state: res.data.payment, testPaid: res.data.test_paid };
    if (last.state === "verified" || last.state === "paid" || last.testPaid) break;
  }
  return last;
}

function firstFailure() {
  try {
    if (sessionStorage.getItem("pay:reloaded")) return false;
    sessionStorage.setItem("pay:reloaded", "1");
    return true;
  } catch {
    return false;
  }
}

export async function payOnline(orderId: string, buyer: { name: string; phone: string; email?: string }): Promise<OnlineResult> {
  // Both at once: the window opens sooner after the tap.
  const [start, ready] = await Promise.all([post<Start>(`${orderId}/online`), loadRazorpay()]);
  if (!start.ok) return { error: start.error, unavailable: start.code === "online_unavailable" };
  if (!ready || !window.Razorpay) {
    // Someone who came here from another page of the site still has that page's security policy,
    // which doesn't allow Razorpay (public/_headers). One reload gives the shop page's own; the
    // order stays on screen.
    if (firstFailure()) {
      window.location.reload();
      return new Promise<never>(() => {});
    }
    return { error: "Payment page nahi khula. Internet check karke phir try karo, ya UPI se pay karo.", unavailable: true };
  }

  const Razorpay = window.Razorpay;
  const { data } = start;
  const paid = await new Promise<boolean | null>((resolve) => {
    try {
      new Razorpay({
        key: data.key_id,
        order_id: data.gateway_order_id,
        amount: data.amount_paise,
        currency: "INR",
        name: data.shop,
        description: "Order payment",
        prefill: { name: buyer.name, contact: buyer.phone && `+91${buyer.phone}`, email: buyer.email ?? "" },
        theme: { color: getComputedStyle(document.documentElement).getPropertyValue("--color-accent").trim() || "#15803d" },
        handler: () => resolve(true),
        modal: { ondismiss: () => resolve(false) },
      }).open();
    } catch {
      resolve(null);
    }
  });
  if (paid === null) return { error: "Payment page nahi khula. Phir try karo, ya UPI se pay karo.", unavailable: true };
  // Also after closing the window: the customer may have paid in a UPI app and come back.
  return { ...(await checkOnline(orderId, paid ? 6 : 1)), paid };
}
