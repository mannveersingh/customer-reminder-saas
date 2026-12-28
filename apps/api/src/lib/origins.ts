// ALLOWED_ORIGINS: the comma-separated list of sites (e.g. the Pages URL) that may use the API.

export function allowedOrigins(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
}

// The host names of those sites, e.g. "customer-reminder.pages.dev" or "localhost".
export function allowedHosts(value: string | undefined): string[] {
  return allowedOrigins(value).flatMap((origin) => {
    try {
      return [new URL(origin).hostname];
    } catch {
      return [];
    }
  });
}
