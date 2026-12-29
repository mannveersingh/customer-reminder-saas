import type { Business } from "./business"; // type only: this file must not load Supabase

export function publicLink(slug: string) {
  return `${window.location.origin}/s/${slug}`;
}

type Linked = { slug: string } & Partial<Pick<Business, "own_domain" | "plan" | "plan_expires_at">>;

const isPro = (b: Partial<Pick<Business, "plan" | "plan_expires_at">>) =>
  b.plan === "pro" && !(b.plan_expires_at && new Date(b.plan_expires_at).getTime() < Date.now());

// The link to send to customers: the shop's own domain while it works, else the link with us.
export const shopLink = (b: Linked) => (b.own_domain && isPro(b) ? `https://${b.own_domain}` : publicLink(b.slug));

// A Pro shop's page and poster don't carry our name. Same rule as private.is_pro() in 0012.
export const unbranded = isPro;
