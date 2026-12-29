import { cors } from "hono/cors";
import type { MiddlewareHandler } from "hono";
import { allowedOrigins, originOf } from "../lib/origins";
import type { AppEnv } from "../types";

// Strict CORS: only origins listed in ALLOWED_ORIGINS get CORS headers, and only for what
// the web app uses: GET, and POST with a JSON body. Only the dashboard's /owner/ requests may
// carry a login token. No cookies.
export const strictCors: MiddlewareHandler<AppEnv> = (c, next) => {
  const allowed = allowedOrigins(c.env.ALLOWED_ORIGINS);

  return cors({
    origin: (origin) => {
      const normal = originOf(origin);
      if (normal && allowed.includes(normal)) return origin;
      // The browser then blocks the request before it is sent, so the shop page can only say
      // "could not be sent". This line shows why in the Worker logs. "allowed: 0" means
      // ALLOWED_ORIGINS is not set. A site address is not personal data.
      if (origin) console.log(JSON.stringify({ event: "cors_refused", origin: origin.slice(0, 100), allowed: allowed.length }));
      return null;
    },
    allowMethods: ["GET", "POST", "OPTIONS"],
    allowHeaders: c.req.path.startsWith("/owner/") ? ["Content-Type", "Authorization"] : ["Content-Type"],
    maxAge: 600,
  })(c, next);
};
