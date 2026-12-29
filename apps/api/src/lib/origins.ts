// ALLOWED_ORIGINS: the comma-separated list of sites (e.g. the Pages URL) that may use the API.

// One allowed site in standard form: lower case, no path, no trailing slash. Also takes the
// ways people often type it into a setting: "https://shop.example.in/", "Shop.Example.in"
// (https is assumed) or the value in quotes. Null if it isn't a web address.
export function normalizeOrigin(value: string): string | null {
  const text = value.trim().replace(/^["']+|["']+$/g, "").trim();
  if (!text) return null;
  return originOf(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
}

// The origin of a full web address, or null. Used as is for the browser's Origin header.
export function originOf(url: string | undefined): string | null {
  try {
    const u = new URL(url ?? "");
    return u.protocol === "https:" || u.protocol === "http:" ? u.origin : null;
  } catch {
    return null;
  }
}

export function allowedOrigins(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map(normalizeOrigin)
    .filter((o): o is string => o !== null);
}

// The host names of those sites, e.g. "customer-reminder-saas.pages.dev" or "localhost".
export function allowedHosts(value: string | undefined): string[] {
  return allowedOrigins(value).map((origin) => new URL(origin).hostname);
}
