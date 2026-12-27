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

export function clientIp(header: string | undefined) {
  return header ?? "unknown";
}

// Per IP address.
export function rateLimit(options: Options): MiddlewareHandler {
  const limiter = createLimiter(options);
  return async (c, next) => {
    const wait = limiter(clientIp(c.req.header("CF-Connecting-IP")));
    if (wait) {
      c.header("Retry-After", String(wait));
      return c.json({ error: "Too many requests. Please try again later." }, 429);
    }
    await next();
  };
}
