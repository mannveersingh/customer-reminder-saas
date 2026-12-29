import type { MiddlewareHandler } from "hono";

type Options = { limit: number; windowMs: number };

// v1: in-memory, per Worker instance. Each instance counts separately, so this is a
// basic guard only. Returns 0 when allowed, else the seconds to wait.
export function createLimiter({ limit, windowMs }: Options) {
  const hits = new Map<string, { count: number; resetAt: number }>();

  return (key: string): number => {
    const now = Date.now();
    // Drop expired entries so the map cannot grow forever.
    for (const [k, entry] of hits) {
      if (entry.resetAt <= now) hits.delete(k);
    }
    const entry = hits.get(key) ?? { count: 0, resetAt: now + windowMs };
    entry.count += 1;
    hits.set(key, entry);
    return entry.count > limit ? Math.ceil((entry.resetAt - now) / 1000) : 0;
  };
}

// The key for one client. An IPv6 user usually has a whole /64 block of addresses, so
// IPv6 is counted per /64; otherwise one phone could change address for every request.
// CF-Connecting-IP is set by Cloudflare and can't be faked by the client.
export function clientIp(header: string | undefined) {
  const ip = (header ?? "").trim().toLowerCase();
  if (!ip) return "unknown";
  if (!ip.includes(":")) return ip; // IPv4
  const v4 = ip.match(/:(\d+\.\d+\.\d+\.\d+)$/); // IPv4 written as IPv6 (::ffff:1.2.3.4)
  if (v4) return v4[1];
  const [head, tail] = ip.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return `${groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ""))
    .join(":")}::/64`;
}

// Per IP address.
export function rateLimit(options: Options): MiddlewareHandler {
  const limiter = createLimiter(options);
  return async (c, next) => {
    const wait = limiter(clientIp(c.req.header("CF-Connecting-IP")));
    if (wait) {
      c.header("Retry-After", String(wait));
      return c.json({ error: "Bahut baar try ho gaya. Thodi der baad phir try karo." }, 429);
    }
    await next();
  };
}
