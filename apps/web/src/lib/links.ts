// The shop's social and map links. Only the real sites and only https; the database has the same
// rules (0011_shop_insights.sql). So a shop page can never link to javascript: or to a copycat.

export const SOCIAL = {
  instagram_url: { label: "Instagram", example: "instagram.com/aapki.dukaan", pattern: /^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._/?=&%-]{1,200}$/ },
  facebook_url: { label: "Facebook", example: "facebook.com/aapkidukaan", pattern: /^https:\/\/((www|m|web)\.)?(facebook|fb)\.com\/[A-Za-z0-9._/?=&%-]{1,200}$/ },
  youtube_url: { label: "YouTube", example: "youtube.com/@aapkidukaan", pattern: /^https:\/\/(((www|m)\.)?youtube\.com|youtu\.be)\/[A-Za-z0-9._/?=&%@-]{1,200}$/ },
  x_url: { label: "X (Twitter)", example: "x.com/aapkidukaan", pattern: /^https:\/\/((www|mobile)\.)?(x|twitter)\.com\/[A-Za-z0-9_/?=&%-]{1,200}$/ },
} as const;
export type SocialKey = keyof typeof SOCIAL;
export const SOCIAL_KEYS = Object.keys(SOCIAL) as SocialKey[];

const MAPS = /^https:\/\/(maps\.app\.goo\.gl\/|goo\.gl\/maps\/|(www\.)?google\.(com|co\.in)\/maps[/?]|maps\.google\.(com|co\.in)\/)[^\s<>"'\\]+$/;

// "@sharma.kirana", "instagram.com/sharma" and a link copied with ?igsh=... all become one clean
// address. Null when it is not a link of that site.
export function cleanSocial(key: SocialKey, input: string): string | null {
  const text = input.trim();
  let url: URL;
  try {
    if (/^@[A-Za-z0-9._-]+$/.test(text) && key !== "facebook_url") {
      const home = { instagram_url: "https://instagram.com/", youtube_url: "https://youtube.com/@", x_url: "https://x.com/" }[key];
      url = new URL(home + text.slice(1));
    } else url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.port) return null;
  // Only what names a page stays; tracking codes go.
  const id = url.searchParams.get("id") ?? "";
  const video = url.searchParams.get("v") ?? "";
  const query = key === "facebook_url" && /^\d+$/.test(id) ? `?id=${id}` : key === "youtube_url" && /^[\w-]+$/.test(video) ? `?v=${video}` : "";
  const clean = `https://${url.hostname}${url.pathname}${query}`;
  return SOCIAL[key].pattern.test(clean) ? clean : null;
}

export function cleanMaps(input: string): string | null {
  // Google's "share" text is sometimes the shop's name and then the link.
  const text = /https:\/\/\S+/.exec(input)?.[0] ?? `https://${input.trim()}`;
  return text.length <= 500 && MAPS.test(text) ? text : null;
}

// "18.5074, 73.8077", as Google Maps copies it, or the pin inside a long Maps link.
export function parsePlace(text: string): { lat: number; lng: number } | null {
  const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(text) ?? /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/.exec(text) ?? /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/.exec(text);
  if (!m) return null;
  const [lat, lng] = [Number(m[1]), Number(m[2])];
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

type Place = { name: string; address: string | null; city: string | null; pincode: string | null; maps_url: string | null; lat: number | null; lng: number | null };

// "Dukaan tak ka rasta": the shop's own Maps link, else the pin, else a search for the address.
// Null when the shop has told us nothing about where it is.
export function directionsUrl(b: Place): string | null {
  if (b.maps_url && MAPS.test(b.maps_url)) return b.maps_url;
  const to = b.lat != null && b.lng != null ? `${b.lat},${b.lng}` : b.address ? [b.name, b.address, b.city, b.pincode].filter(Boolean).join(", ") : null;
  return to && `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(to)}`;
}
