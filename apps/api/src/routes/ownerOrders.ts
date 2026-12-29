import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { inBackground, notify } from "../lib/notify";
import type { EmailKind, EmailOrder } from "../lib/orderEmails";
import { userId } from "../lib/supabase";
import { parseJson } from "../lib/validate";
import type { AppEnv } from "../types";

// The dashboard changes an order in Supabase itself (as the owner or staff, with RLS), then calls this
// so the customer gets an email. The email always follows what is saved in the database: the
// request can't choose the text, the address or the state, only which change to look at.
const notifySchema = z.object({ event: z.enum(["status", "payment"]) });

const STATUS_EMAILS: Record<EmailOrder["status"], EmailKind[]> = {
  new: [],
  confirmed: ["order_confirmed"],
  delivered: ["order_delivered"],
  cancelled: ["order_cancelled"],
};

export const ownerOrders = new Hono<AppEnv>();

ownerOrders.post(
  "/:id/notify",
  bodyLimit({ maxSize: 1024, onError: (c) => c.json({ error: "Request is too large." }, 413) }),
  async (c) => {
    const id = z.uuid().safeParse(c.req.param("id"));
    if (!id.success) return c.json({ error: "Not found" }, 404);
    const { event } = await parseJson(c, notifySchema);
    const user = await userId(c.env, c.req.header("Authorization"));
    if (!user) return c.json({ error: "Dobara login karo." }, 401);

    const kinds = (o: EmailOrder): EmailKind[] =>
      event === "status" ? STATUS_EMAILS[o.status] : o.payment_claim === "verified" ? ["payment_verified"] : [];
    inBackground(c, notify(c.env, id.data, kinds, { owner: user }));
    return c.json({ ok: true }, 202);
  },
);
