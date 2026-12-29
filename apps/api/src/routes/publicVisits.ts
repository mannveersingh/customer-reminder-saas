import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { log } from "../lib/log";
import { inBackground } from "../lib/notify";
import { callFunction } from "../lib/supabase";
import { parseJson } from "../lib/validate";
import type { AppEnv } from "../types";

// The shop page counts a visit, or that a product was opened. `visitor` is a random number that
// the page made for this shop only (apps/web/src/lib/visits.ts). The IP address and the browser
// are never saved or logged. The answer comes before anything is saved: counting must not slow
// a shop page down, and a lost count is not a problem.
const visitSchema = z.object({ business_id: z.uuid(), visitor: z.uuid(), product_id: z.uuid().optional() });

export const publicVisits = new Hono<AppEnv>();

publicVisits.post(
  "/",
  bodyLimit({ maxSize: 512, onError: (c) => c.json({ error: "Request is too large." }, 413) }),
  async (c) => {
    const input = await parseJson(c, visitSchema);
    inBackground(
      c,
      callFunction(c.env, "record_visit", {
        p_business_id: input.business_id,
        p_visitor: input.visitor,
        p_product_id: input.product_id ?? null,
      }).then(({ error }) => {
        if (error) log("visit_failed", { reason: `db_${error.code ?? "unknown"}` });
      }),
    );
    return c.body(null, 204);
  },
);
