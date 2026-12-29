import { SHOPS_HOST } from "../config";
import type { Bindings } from "../types";

// A shop's own domain: reading what the owner typed, checking their DNS, and Cloudflare for SaaS,
// which makes the certificate. https://developers.cloudflare.com/cloudflare-for-platforms/

// ---- What the owner typed ----

// Second-level endings where a name is registered one level lower: "ramesh.co.in".
const SECOND_LEVEL = new Set(["co", "com", "net", "org", "firm", "gen", "ind", "info", "biz", "me", "shop"]);

export type Domain = {
  host: string; // "www.rameshkirana.com"
  name: string; // the part to type at the domain company: "www"
  root: string; // "rameshkirana.com"
};

// Takes "RameshKirana.com", "https://www.rameshkirana.com/" and so on. The plain domain becomes
// "www.": most domain companies can't point the plain one to another name. Null: not a domain.
export function readDomain(input: string): Domain | null {
  const text = input.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/?#].*$/, "").replace(/\.$/, "");
  if (text.length > 116 || !/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(text)) return null;
  const labels = text.split(".");
  const ending = labels.at(-1)!.length === 2 && labels.length > 2 && SECOND_LEVEL.has(labels.at(-2)!) ? 2 : 1;
  const root = labels.slice(-ending - 1).join(".");
  const extra = labels.slice(0, -ending - 1);
  if (extra.length > 1) return null;
  const name = extra[0] ?? "www";
  return { host: `${name}.${root}`, name, root };
}

// ---- DNS ----

export type DnsProblem = "unknown" | "no_domain" | "missing" | "doubled" | "not_cname" | "wrong";

type Answer = { status: number; data: string[] }; // status 0: fine, 3: there is no such name

const TYPES = { A: 1, NS: 2, CNAME: 5 };

async function lookUp(name: string, type: keyof typeof TYPES): Promise<Answer | null> {
  try {
    const res = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`, {
      headers: { Accept: "application/dns-json" },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { Status?: number; Answer?: { type: number; data: string }[] };
    const data = (body.Answer ?? []).filter((a) => a.type === TYPES[type]).map((a) => String(a.data).toLowerCase().replace(/\.$/, ""));
    return typeof body.Status === "number" ? { status: body.Status, data } : null;
  } catch {
    return null;
  }
}

export const targetOf = (target: string) => `${target}.${SHOPS_HOST}`;

// Null: the domain points to this shop's own target, so its owner wants it here. Otherwise what
// is wrong, and what was found instead.
export async function checkDns(d: Domain, target: string): Promise<{ problem: DnsProblem; found?: string } | null> {
  const cname = await lookUp(d.host, "CNAME");
  if (!cname || (cname.status !== 0 && cname.status !== 3)) return { problem: "unknown" };
  if (cname.data.length > 0) return cname.data[0] === targetOf(target) ? null : { problem: "wrong", found: cname.data[0].slice(0, 120) };

  const [address, domain, doubled] = await Promise.all([lookUp(d.host, "A"), lookUp(d.root, "NS"), lookUp(`${d.host}.${d.root}`, "CNAME")]);
  if (domain?.status === 3) return { problem: "no_domain" };
  // The domain company added the domain to a name that already had it.
  if (doubled?.data[0] === targetOf(target)) return { problem: "doubled" };
  if (address && address.data.length > 0) return { problem: "not_cname", found: address.data[0].slice(0, 120) };
  return { problem: "missing" };
}

// ---- Cloudflare for SaaS ----

export const domainsReady = (env: Bindings) => Boolean(env.CLOUDFLARE_DOMAINS_TOKEN?.trim() && env.CLOUDFLARE_ZONE_ID?.trim());

type CustomHostname = { id: string; hostname: string; status: string; ssl?: { status?: string } | null };
type CfAnswer<T> = { ok: true; data: T } | { ok: false; status: number };

async function cloudflare<T>(env: Bindings, method: string, path: string, body?: unknown): Promise<CfAnswer<T>> {
  try {
    const res = await fetch(`https://api.cloudflare.com/client/v4/zones/${env.CLOUDFLARE_ZONE_ID!.trim()}/custom_hostnames${path}`, {
      method,
      headers: { Authorization: `Bearer ${env.CLOUDFLARE_DOMAINS_TOKEN!.trim()}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    const json = (await res.json().catch(() => null)) as { success?: boolean; result?: T } | null;
    return res.ok && json?.success && json.result ? { ok: true, data: json.result } : { ok: false, status: res.status };
  } catch {
    return { ok: false, status: 0 };
  }
}

// http: Cloudflare proves the domain by itself, because it already points here.
const SSL = { method: "http", type: "dv", settings: { min_tls_version: "1.2" } };

export type HostState = { ok: true; id: string; live: boolean } | { ok: false; status: number };

function stateOf(h: CustomHostname): HostState {
  return { ok: true, id: h.id, live: h.status === "active" && h.ssl?.status === "active" };
}

const find = async (env: Bindings, host: string) => {
  const found = await cloudflare<CustomHostname[]>(env, "GET", `?hostname=${encodeURIComponent(host)}`);
  return found.ok ? found.data.find((h) => h.hostname === host) : undefined;
};

// Sets the domain up at Cloudflare, or tells how far it is. Call only after checkDns().
export async function hostState(env: Bindings, host: string, id: string | null): Promise<HostState> {
  if (id) {
    const known = await cloudflare<CustomHostname>(env, "GET", `/${encodeURIComponent(id)}`);
    if (known.ok && known.data.hostname === host) {
      const ssl = known.data.ssl?.status ?? "";
      // Cloudflare gave up waiting: ask it to start again.
      if (/timed_out|expired|inactive/.test(ssl)) await cloudflare(env, "PATCH", `/${encodeURIComponent(id)}`, { ssl: SSL });
      return stateOf(known.data);
    }
    if (!known.ok && known.status !== 404) return known;
  }
  const made = await cloudflare<CustomHostname>(env, "POST", "", { hostname: host, ssl: SSL });
  if (made.ok) return stateOf(made.data);
  // Left over from before, for example when the first answer was lost.
  const old = await find(env, host);
  return old ? stateOf(old) : made;
}

// True when the domain is no longer at Cloudflare.
export async function removeHost(env: Bindings, id: string): Promise<boolean> {
  const res = await fetch(`https://api.cloudflare.com/client/v4/zones/${env.CLOUDFLARE_ZONE_ID!.trim()}/custom_hostnames/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${env.CLOUDFLARE_DOMAINS_TOKEN!.trim()}` },
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  return res !== null && (res.ok || res.status === 404);
}
