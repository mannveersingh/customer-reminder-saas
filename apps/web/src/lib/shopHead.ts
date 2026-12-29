import { APP_NAME, SITE_URL } from "../config";
import type { Head } from "./head";
import { DAYS } from "./hours";
import { directionsUrl, SOCIAL, SOCIAL_KEYS, type SocialKey } from "./links";
import { formatPaise } from "./money";
import { oneLine } from "./text";

// Title, link preview and Google data of one shop page. Used by src/edge/worker.ts (for
// WhatsApp, Facebook and search engines) and by the shop page itself. Only public facts.
export type ShopForHead = {
  name: string;
  slug: string;
  type: "shop" | "service" | "both";
  whatsapp_number: string | null;
  city: string | null;
  category: string | null;
  address: string | null;
  logo_path: string | null;
  cover_path: string | null;
  opens_at: string | null;
  closes_at: string | null;
  weekly_off: number | null;
  list_in_search: boolean;
  products: { name: string; price_paise: number }[];
  tagline: string | null;
  about: string | null;
  pincode: string | null;
  lat: number | null;
  lng: number | null;
  maps_url: string | null;
  white_label?: boolean;
  domain?: string | null;
} & Record<SocialKey, string | null>;

const clean = (text: string | null) => (text ? oneLine(text) : "");
const join = (parts: string[], by: string) => parts.filter(Boolean).join(by);

export function shopTitle(s: Pick<ShopForHead, "name" | "category" | "city">) {
  const where = join([clean(s.category), clean(s.city)], ", ");
  return `${clean(s.name)}${where ? ` – ${where}` : ""}`;
}

export function shopDescription(s: Pick<ShopForHead, "type" | "category" | "products">) {
  const items = s.products.slice(0, 4).map((p) => clean(p.name));
  if (items.length) return `${items.join(", ")}${s.products.length > items.length ? " aur bhi" : ""}. Rate dekho aur ghar baithe order karo. WhatsApp par order karo!`;
  const what = clean(s.category);
  if (s.type === "service") return `${what || "Service aur repair"} ke liye humse baat karo. WhatsApp par booking karo!`;
  return `${what ? `${what}: ` : ""}rate dekho aur ghar baithe order karo. WhatsApp par order karo!`;
}

// The page's one official address, also when it is opened on the other one.
export const shopUrl = (s: Pick<ShopForHead, "slug" | "domain">) =>
  s.domain && /^[a-z0-9.-]+$/.test(s.domain) ? `https://${s.domain}/` : `${SITE_URL}/s/${s.slug}`;

export const photo = (supabaseOrigin: string, path: string) => `${supabaseOrigin}/storage/v1/object/public/product-images/${path}`;

export function shopHead(s: ShopForHead, supabaseOrigin: string): Head {
  const picture = s.cover_path ?? s.logo_path;
  const image = picture ? photo(supabaseOrigin, picture) : undefined;
  const path = `/s/${s.slug}`;
  const title = shopTitle(s);
  const description = shopDescription(s);
  const prices = s.products.map((p) => p.price_paise);
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const social = SOCIAL_KEYS.map((k) => s[k]).filter((link, i): link is string => Boolean(link) && SOCIAL[SOCIAL_KEYS[i]].pattern.test(link!));
  const map = directionsUrl(s);
  const about = clean(s.about) || clean(s.tagline);
  return {
    title,
    description,
    path,
    url: shopUrl(s),
    brand: s.white_label ? clean(s.name) : undefined,
    image,
    imageAlt: image ? `${clean(s.name)} ki photo` : APP_NAME,
    noindex: !s.list_in_search,
    // Only what the shop told us. No ratings or reviews: we have none.
    jsonLd: {
      "@context": "https://schema.org",
      "@type": s.type === "service" ? "LocalBusiness" : "Store",
      name: clean(s.name),
      description: about || description,
      url: shopUrl(s),
      ...(image && { image }),
      ...(s.logo_path && { logo: photo(supabaseOrigin, s.logo_path) }),
      ...(s.whatsapp_number && { telephone: `+91${s.whatsapp_number}` }),
      // The shop's own pages elsewhere, so that Google knows they are the same shop.
      ...(social.length > 0 && { sameAs: social }),
      ...((s.city || s.address || s.pincode) && {
        address: {
          "@type": "PostalAddress",
          ...(s.address && { streetAddress: clean(s.address) }),
          ...(s.city && { addressLocality: clean(s.city) }),
          ...(s.pincode && { postalCode: s.pincode }),
          addressCountry: "IN",
        },
      }),
      ...(s.lat != null && s.lng != null && { geo: { "@type": "GeoCoordinates", latitude: s.lat, longitude: s.lng } }),
      ...(map && { hasMap: map }),
      ...(s.opens_at &&
        s.closes_at && {
          openingHoursSpecification: {
            "@type": "OpeningHoursSpecification",
            dayOfWeek: DAYS.filter((_, i) => i !== s.weekly_off),
            opens: s.opens_at,
            closes: s.closes_at,
          },
        }),
      ...(prices.length > 0 && { priceRange: low === high ? formatPaise(low) : `${formatPaise(low)} - ${formatPaise(high)}` }),
    },
  };
}
