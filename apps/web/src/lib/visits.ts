import { hasSavedSession } from "./savedSession";
import { API_URL } from "./shop";
import { uuid } from "./uuid";

// Counts who opens a shop page, for that shop only. Each shop gets its own random number in this
// browser, so two shops can't find out that they have the same visitor. Nothing about the phone
// or the browser is read. The number is replaced after 90 days, like the rows in the database.
const DAYS_90 = 90 * 86_400_000;

export function visitorFor(businessId: string): string | null {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  if (nav.globalPrivacyControl || nav.doNotTrack === "1") return null; // asked not to be counted
  if (hasSavedSession()) return null; // a shopkeeper looking at the page
  const key = `shop:${businessId}:visitor`;
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null") as { id: string; at: number } | null;
    if (saved && Date.now() - saved.at < DAYS_90) return saved.id;
    const id = uuid();
    localStorage.setItem(key, JSON.stringify({ id, at: Date.now() }));
    return id;
  } catch {
    return null; // no storage: every page load would look like a new person
  }
}

const sent = new Set<string>(); // once per page load; the database counts once per day

export function countVisit(businessId: string, productId?: string) {
  const key = `${businessId}:${productId ?? ""}`;
  if (sent.has(key) || !API_URL) return;
  const visitor = visitorFor(businessId);
  if (!visitor) return;
  sent.add(key);
  void fetch(`${API_URL}/public/visits`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ business_id: businessId, visitor, product_id: productId }),
    keepalive: true,
  }).catch(() => {}); // a lost count is no problem
}
