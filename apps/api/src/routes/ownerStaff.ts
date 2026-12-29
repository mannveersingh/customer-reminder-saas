import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { emailConfigured, maskEmail, sendEmail } from "../lib/email";
import { inviteEmail } from "../lib/inviteEmail";
import { log } from "../lib/log";
import { allowedOrigins } from "../lib/origins";
import { callFunction, userId } from "../lib/supabase";
import { parseJson } from "../lib/validate";
import type { AppEnv } from "../types";

// The owner invites someone to work in the shop. The database checks that this user owns the
// shop, the plan's limit and the daily limit, and makes the secret link. The link goes to the
// invited email, and back to the owner, who may also send it on WhatsApp: it only works for a
// login with that email.
const inviteSchema = z.object({
  business_id: z.uuid(),
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  role: z.enum(["manager", "staff"]),
});

const ERRORS: Record<string, { status: 400 | 403 | 409 | 429; error: string }> = {
  not_owner: { status: 403, error: "Staff sirf dukaan ka owner jod sakta hai." },
  own_email: { status: 400, error: "Ye aapka apna email hai. Staff ka email daalo." },
  already_member: { status: 409, error: "Ye pehle se aapki dukaan mein hai." },
  staff_limit: { status: 409, error: "Aapke plan mein aur staff ki jagah nahi hai. Plan upgrade karo ya kisi ko hatao." },
  too_many_invites: { status: 429, error: "Aaj bahut invite bhej diye. Kal phir try karo." },
};

export const ownerStaff = new Hono<AppEnv>();

ownerStaff.post(
  "/invites",
  bodyLimit({ maxSize: 2048, onError: (c) => c.json({ error: "Request is too large." }, 413) }),
  async (c) => {
    const user = await userId(c.env, c.req.header("Authorization"));
    if (!user) return c.json({ error: "Dobara login karo." }, 401);
    const input = await parseJson(c, inviteSchema);

    const { data, error } = await callFunction<{ token: string; business_name: string }>(c.env, "create_staff_invite", {
      p_user: user,
      p_business_id: input.business_id,
      p_email: input.email,
      p_role: input.role,
    });
    if (error) {
      const known = error.code === "P0001" && error.message ? ERRORS[error.message] : undefined;
      log("invite_rejected", { reason: known ? String(error.message) : `db_${error.code ?? "unknown"}` });
      return c.json({ error: known?.error ?? "Invite nahi bana. Phir try karo." }, known?.status ?? 502);
    }

    const sites = allowedOrigins(c.env.ALLOWED_ORIGINS);
    const site = sites.find((s) => s.startsWith("https://")) ?? sites[0];
    // After "#", so the secret never reaches a server log.
    const url = `${site}/join#${data.token}`;

    let emailed = false;
    if (emailConfigured(c.env)) {
      const result = await sendEmail(c.env, { to: input.email, ...inviteEmail(data.business_name, input.role, url) });
      emailed = result.ok;
      const facts = { kind: "staff_invite", to: maskEmail(input.email) };
      if (result.ok) log("email_sent", facts);
      else log("email_failed", { ...facts, reason: result.reason });
    }
    return c.json({ url, emailed }, 201);
  },
);
