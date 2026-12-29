import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { checkDns, domainsReady, hostState, readDomain, removeHost, targetOf, type DnsProblem, type Domain } from "../lib/domains";
import { log } from "../lib/log";
import { callFunction, userId, type DbError } from "../lib/supabase";
import { parseJson } from "../lib/validate";
import { createLimiter } from "../middleware/rateLimit";
import type { AppEnv } from "../types";

// "Apna domain" in the dashboard, for the Pro plan. As with payments, the shop is looked up from
// the login. The database checks the plan, that a domain belongs to one shop only, and refuses
// reserved names (0012_shop_domains.sql). A domain goes on only after DNS shows that its owner
// pointed it to this shop's own target.

type OwnerEnv = AppEnv & { Variables: { owner: string } };

// domain_status()
type Status = {
  pro: boolean;
  hostname: string | null;
  target: string | null;
  status: "pending" | "issuing" | "live" | null;
  cloudflare_id: string | null;
};

// "Check karo" also runs by itself while the certificate is being made.
const perOwner = createLimiter({ limit: 60, windowMs: 10 * 60_000 });
const RETRY = "Abhi nahi ho paya. Thodi der baad phir try karo.";
const NOT_READY = "Apna domain wali suvidha abhi chalu nahi hui hai.";
const FORMAT = "Domain sahi nahi lag raha. Aise likho: rameshkirana.com";

const DB_ERRORS: Record<string, { status: 403 | 404 | 409 | 422; error: string }> = {
  no_business: { status: 404, error: "Pehle apni dukaan banao." },
  pro_needed: { status: 403, error: "Apna domain Pro plan mein milta hai." },
  domain_format: { status: 422, error: FORMAT },
  domain_reserved: { status: 422, error: "Ye domain yahan nahi jud sakta. Apna khareeda hua domain daalo." },
  domain_blocked: { status: 422, error: "Is naam ka domain nahi jud sakta. Bank, payment app ya galat shabd wale naam mana hain." },
  domain_taken: { status: 409, error: "Ye domain pehle se kisi aur dukaan se juda hai. Agar domain aapka hai to support se baat karo." },
  disconnect_first: { status: 409, error: "Pehle purana domain hatao, phir naya jodo." },
  no_domain: { status: 409, error: "Pehle apna domain likho." },
  domains_full: { status: 409, error: "Abhi naye domain nahi jud sakte. Support se baat karo, hum jaldi jagah banayenge." },
};

const DNS_ERRORS: Record<DnsProblem, (d: Domain, found?: string) => string> = {
  unknown: () => "Domain abhi check nahi ho paya. Thodi der baad phir “Check karo” dabao.",
  no_domain: (d) => `${d.root} naam ka domain abhi internet par nahi mila. Spelling dekho. Naya khareeda hai to kuch ghante ruko.`,
  missing: (d) => `${d.host} ka CNAME record abhi nahi dikha. Record abhi daala hai to 10-15 minute ruk kar phir check karo (kabhi kabhi kuch ghante lagte hain).`,
  doubled: (d) => `Record ke Name mein domain do baar aa gaya. Name mein sirf “${d.name}” likho, poora domain nahi.`,
  not_cname: (d, found) =>
    `${d.host} abhi kahin aur khulta hai${found ? ` (${found})` : ""}. “${d.name}” naam ka purana A record hatao aur CNAME record daalo. Domain Cloudflare par hai to record ka orange badal band karke “DNS only” karo.`,
  wrong: (_, found) => `CNAME record mila, par wo kahin aur ja raha hai${found ? `: ${found}` : ""}. Uski Value hata kar step 2 wali Value paste karo.`,
};

function answer(c: Context<OwnerEnv>, s: Status | null, problem?: string) {
  c.header("Cache-Control", "no-store");
  const d = s?.hostname ? readDomain(s.hostname) : null;
  return c.json({
    available: s !== null && domainsReady(c.env),
    pro: s?.pro ?? false,
    status: s?.status ?? null,
    hostname: d?.host ?? null,
    root: d?.root ?? null,
    record: d && s?.target ? { name: d.name, value: targetOf(s.target) } : null,
    problem: problem ?? null,
  });
}

function refuse(c: Context<OwnerEnv>, error: DbError) {
  const known = error.code === "P0001" && error.message ? DB_ERRORS[error.message] : undefined;
  if (!known) log("domain_failed", { reason: `db_${error.code ?? "unknown"}` });
  return known ? c.json({ error: known.error, code: error.message! }, known.status) : c.json({ error: RETRY }, 502);
}

export const ownerDomain = new Hono<OwnerEnv>();

ownerDomain.use(
  "*",
  bodyLimit({ maxSize: 1024, onError: (c) => c.json({ error: "Request is too large." }, 413) }),
  createMiddleware<OwnerEnv>(async (c, next) => {
    const owner = await userId(c.env, c.req.header("Authorization"));
    if (!owner) return c.json({ error: "Dobara login karo." }, 401);
    const wait = c.req.method === "POST" ? perOwner(owner) : 0;
    if (wait) {
      c.header("Retry-After", String(wait));
      return c.json({ error: "Bahut baar try ho gaya. Thodi der baad phir try karo." }, 429);
    }
    c.set("owner", owner);
    await next();
  }),
);

const status = (c: Context<OwnerEnv>) => callFunction<Status | null>(c.env, "domain_status", { p_owner: c.get("owner") });

ownerDomain.get("/", async (c) => {
  const { data, error } = await status(c);
  // PGRST202: 0012_shop_domains.sql has not been run yet.
  if (error) return error.code === "PGRST202" ? answer(c, null) : refuse(c, error);
  return data ? answer(c, data) : refuse(c, { code: "P0001", message: "no_business" });
});

ownerDomain.post("/connect", async (c) => {
  if (!domainsReady(c.env)) return c.json({ error: NOT_READY }, 503);
  const input = await parseJson(c, z.object({ domain: z.string().max(300) }));
  const domain = readDomain(input.domain);
  if (!domain) return c.json({ error: FORMAT, code: "domain_format" }, 422);
  const { data, error } = await callFunction<Status>(c.env, "domain_choose", { p_owner: c.get("owner"), p_host: domain.host });
  return error ? refuse(c, error) : answer(c, data);
});

ownerDomain.post("/check", async (c) => {
  if (!domainsReady(c.env)) return c.json({ error: NOT_READY }, 503);
  const { data: s, error } = await status(c);
  if (error) return refuse(c, error);
  const domain = s?.hostname ? readDomain(s.hostname) : null;
  if (!s?.target || !domain) return refuse(c, { code: "P0001", message: "no_domain" });

  const args = { p_owner: c.get("owner"), p_host: domain.host };
  const allowed = await callFunction<boolean>(c.env, "domain_may_start", args);
  if (allowed.error) return refuse(c, allowed.error);

  const save = (next: "issuing" | "live", id: string) => callFunction<Status>(c.env, "domain_progress", { ...args, p_status: next, p_cloudflare_id: id });

  const wrong = await checkDns(domain, s.target);
  if (wrong) {
    const message = DNS_ERRORS[wrong.problem](domain, wrong.found);
    // It worked before and the record is gone: our own link is the shop's address again.
    if (s.status === "live" && wrong.problem !== "unknown") {
      const paused = await save("issuing", s.cloudflare_id!);
      return paused.error ? refuse(c, paused.error) : answer(c, paused.data, message);
    }
    return answer(c, s, message);
  }

  const host = await hostState(c.env, domain.host, s.cloudflare_id);
  if (!host.ok) {
    log("domain_failed", { reason: `cloudflare_${host.status || "unreachable"}` });
    return c.json({ error: "Aapka DNS record sahi hai, par hamari taraf se domain chalu nahi ho paya. Thodi der baad phir check karo." }, 502);
  }
  const saved = await save(host.live ? "live" : "issuing", host.id);
  if (saved.error) {
    // Another shop finished with the same domain in between: leave that shop's setup alone.
    return refuse(c, saved.error);
  }
  if (host.live && s.status !== "live") log("domain_live");
  return answer(c, saved.data);
});

// First at Cloudflare, then here: if the first fails, the owner can simply try again.
ownerDomain.post("/disconnect", async (c) => {
  const { data: s, error } = await status(c);
  if (error) return refuse(c, error);
  if (s?.cloudflare_id && !(domainsReady(c.env) && (await removeHost(c.env, s.cloudflare_id)))) {
    log("domain_failed", { reason: "cloudflare_remove" });
    return c.json({ error: "Domain abhi nahi hata. Thodi der baad phir try karo." }, 502);
  }
  const done = await callFunction<Status | null>(c.env, "domain_disconnect", { p_owner: c.get("owner") });
  if (done.error) return refuse(c, done.error);
  log("domain_removed");
  return answer(c, done.data);
});
