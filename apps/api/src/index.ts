import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { strictCors } from "./middleware/cors";
import { rateLimit } from "./middleware/rateLimit";
import { securityHeaders } from "./middleware/securityHeaders";
import type { AppEnv } from "./types";

const app = new Hono<AppEnv>();

app.use("*", securityHeaders);
app.use("*", strictCors);
app.use("*", rateLimit({ limit: 60, windowMs: 60_000 }));

app.get("/health", (c) => c.json({ ok: true }));

app.notFound((c) => c.json({ error: "Not found" }, 404));

app.onError((err, c) => {
  if (err instanceof HTTPException) {
    return c.json({ error: err.message }, err.status);
  }
  console.error(err);
  return c.json({ error: "Something went wrong" }, 500);
});

export default app;
