import { cors } from "hono/cors";
import type { MiddlewareHandler } from "hono";
import { allowedOrigins } from "../lib/origins";
import type { AppEnv } from "../types";

// Strict CORS: only origins listed in ALLOWED_ORIGINS get CORS headers, and only for what
// the shop page uses: GET /health and POST /public/orders with a JSON body. No cookies.
export const strictCors: MiddlewareHandler<AppEnv> = (c, next) => {
  const allowed = allowedOrigins(c.env.ALLOWED_ORIGINS);

  return cors({
    origin: (origin) => (allowed.includes(origin) ? origin : null),
    allowMethods: ["GET", "POST", "OPTIONS"],
    allowHeaders: ["Content-Type"],
    maxAge: 600,
  })(c, next);
};
