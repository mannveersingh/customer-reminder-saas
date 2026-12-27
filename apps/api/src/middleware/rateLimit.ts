import type { MiddlewareHandler } from "hono";

type Options = { limit: number; windowMs: number };

// v1: in-memory, per IP, per Worker instance. Each instance counts separately,
// so this is a basic guard only. Move to a shared store if abuse becomes a problem.
export function rateLimit({ limit, windowMs }: Options): MiddlewareHandler {
  const hits = new Map<string, { count: number; resetAt: number }>();

  return async (c, next) => {
    const now = Date.now();
    const ip = c.req.header("CF-Connecting-IP") ?? "unknown";

    // Drop expired entries so the map cannot grow forever.
    for (const [key, entry] of hits) {
      if (entry.resetAt <= now) hits.delete(key);
    }

    const entry = hits.get(ip) ?? { count: 0, resetAt: now + windowMs };
    entry.count += 1;
    hits.set(ip, entry);

    if (entry.count > limit) {
      c.header("Retry-After", String(Math.ceil((entry.resetAt - now) / 1000)));
      return c.json({ error: "Too many requests. Please try again later." }, 429);
    }
    await next();
  };
}
