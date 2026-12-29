// A Pro shop on its own domain (0012).
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { ANON, ATTA, OWNER_A, OWNER_B, SERVICE, SHOP, WORKER, owner, placeOrder, rolledBack, startDatabase, type Sql } from "./db";

let db: PGlite;
beforeAll(async () => {
  db = await startDatabase();
});

const A = owner(OWNER_A);
const HOST = "www.rameshkirana.com";
const CF = "023e105f-4ecf-48ad-9ca3-1a8372d0c353";

const call = async (sql: Sql, name: string, params: unknown[], who: Parameters<Sql>[0] = WORKER) =>
  sql(who, `select public.${name}(${params.map((_, i) => `$${i + 1}`).join(", ")}) as r`, params);
const ok = async (sql: Sql, name: string, params: unknown[], who?: Parameters<Sql>[0]) => {
  const r = await call(sql, name, params, who);
  if (r.error) throw new Error(r.error);
  return r.rows[0].r;
};
const plan = (sql: Sql, id: string, plan: string, expires = "now() + interval '1 day'") =>
  sql("postgres", `update public.businesses set plan = '${plan}', plan_expires_at = ${expires} where id = '${id}'`);
const goLive = async (sql: Sql, who = OWNER_A, host = HOST) => {
  await ok(sql, "domain_choose", [who, host]);
  await ok(sql, "domain_progress", [who, host, "issuing", CF]);
  return ok(sql, "domain_progress", [who, host, "live", CF]);
};
const shop = (sql: Sql) => ok(sql, "public_shop", ["demo-kirana"], ANON);

describe("connecting a domain", () => {
  it("is for Pro only, also when the plan has ended", () =>
    rolledBack(db, async (sql) => {
      for (const p of ["free", "lite"]) {
        await plan(sql, SHOP, p);
        expect((await call(sql, "domain_choose", [OWNER_A, HOST])).error).toBe("pro_needed");
      }
      await plan(sql, SHOP, "pro", "now() - interval '1 minute'");
      for (const [name, params] of [
        ["domain_choose", [OWNER_A, HOST]],
        ["domain_may_start", [OWNER_A, HOST]],
        ["domain_progress", [OWNER_A, HOST, "live", CF]],
      ] as const) expect((await call(sql, name, [...params])).error, name).toBe("pro_needed");
      expect((await call(sql, "domain_choose", ["33333333-3333-4333-8333-333333333333", HOST])).error).toBe("no_business");
    }));

  it("goes from typed to live, and is written to the log", () =>
    rolledBack(db, async (sql) => {
      await plan(sql, SHOP, "pro");
      const typed = await ok(sql, "domain_choose", [OWNER_A, "www.typo.com"]);
      const fixed = await ok(sql, "domain_choose", [OWNER_A, HOST]);
      expect(fixed).toMatchObject({ pro: true, hostname: HOST, status: "pending", target: typed.target });
      expect(typed.target).toMatch(/^[a-z0-9]{20}$/);
      expect(await ok(sql, "domain_shop", [HOST], ANON)).toBeNull(); // only typed: shown nowhere
      expect((await shop(sql)).domain).toBeNull();
      expect(await ok(sql, "domain_may_start", [OWNER_A, HOST])).toBe(true);
      expect((await call(sql, "domain_may_start", [OWNER_A, "www.typo.com"])).error).toBe("no_domain");

      await ok(sql, "domain_progress", [OWNER_A, HOST, "issuing", CF]);
      expect((await shop(sql)).domain).toBeNull();
      expect(await ok(sql, "domain_shop", [HOST], ANON)).toEqual({ slug: "demo-kirana", pro: true });
      expect((await call(sql, "domain_choose", [OWNER_A, "www.other.com"])).error).toBe("disconnect_first");

      await ok(sql, "domain_progress", [OWNER_A, HOST, "live", CF]);
      expect(await shop(sql)).toMatchObject({ domain: HOST, white_label: true });
      expect(await ok(sql, "sitemap_shops", [])).toEqual(["demo-cooling"]);

      // DNS broke: our link is the address again.
      await ok(sql, "domain_progress", [OWNER_A, HOST, "issuing", CF]);
      expect((await shop(sql)).domain).toBeNull();

      expect(await ok(sql, "domain_disconnect", [OWNER_A])).toMatchObject({ hostname: null, status: null });
      expect(await ok(sql, "domain_shop", [HOST], ANON)).toBeNull();
      expect(await ok(sql, "sitemap_shops", [])).toEqual(["demo-cooling", "demo-kirana"]);
      const log = await sql(A, "select action, who, details from public.business_activity($1) where action like 'domain%' order by action", [SHOP]);
      expect(log.rows).toEqual([
        { action: "domain_live", who: "owner", details: { name: HOST } },
        { action: "domain_removed", who: "owner", details: { name: HOST } },
      ]);
    }));

  it("one domain, one shop; typing it blocks nobody", () =>
    rolledBack(db, async (sql) => {
      await plan(sql, SHOP, "pro");
      await plan(sql, SERVICE, "pro");
      const a = await ok(sql, "domain_choose", [OWNER_A, HOST]);
      const b = await ok(sql, "domain_choose", [OWNER_B, HOST]);
      expect(a.target).not.toBe(b.target);
      await ok(sql, "domain_progress", [OWNER_B, HOST, "issuing", CF]);
      expect((await call(sql, "domain_may_start", [OWNER_A, HOST])).error).toBe("domain_taken");
      expect((await call(sql, "domain_progress", [OWNER_A, HOST, "live", CF])).error).toBe("domain_taken");
      expect((await call(sql, "domain_choose", [OWNER_A, HOST])).error).toBe("domain_taken");
      expect(await ok(sql, "domain_shop", [HOST], ANON)).toEqual({ slug: "demo-cooling", pro: true });
      await ok(sql, "domain_disconnect", [OWNER_A]);
      expect((await ok(sql, "domain_status", [OWNER_B])).status).toBe("issuing");
    }));

  it("stops before Cloudflare starts to charge", () =>
    rolledBack(db, async (sql) => {
      await plan(sql, SHOP, "pro");
      await ok(sql, "domain_choose", [OWNER_A, HOST]);
      await sql("postgres", `insert into auth.users (id) select ('99999999-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid from generate_series(1, 95) i`);
      const made = await sql("postgres", `with b as (insert into public.businesses (owner_id, name, slug, type)
          select ('99999999-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, 'S', 'many-' || i, 'shop' from generate_series(1, 95) i returning id, slug)
        insert into public.shop_domains (business_id, hostname, target, status, cloudflare_id)
          select id, 'www.' || slug || '.com', substr(md5(slug), 1, 20), 'live', $1 from b`, [CF]);
      expect(made.error).toBeUndefined();
      expect((await call(sql, "domain_may_start", [OWNER_A, HOST])).error).toBe("domains_full");
    }));

  it.each([
    ["www.rameshkirana.com", null], ["shop.ramesh-kirana.co.in", null], ["www.a1.in", null],
    ["rameshkirana.com", "format"], ["www.ramesh_kirana.com", "format"], ["WWW.x.com", "format"], ["www.-x.com", "format"],
    ["www.xn--80ak6aa92e.com", "format"], ["127.0.0.1", "format"], ["https://www.x.com", "format"], ["www.x.com.", "format"],
    ["www.linkifykart.com", "reserved"], ["shops.linkifykart.com", "reserved"], ["www.linkifykart.in", "reserved"],
    ["me.shop.pages.dev", "reserved"], ["www.income.gov.in", "reserved"],
    ["www.paytm-kyc.com", "blocked"], ["www.phone-pe.com", "blocked"], ["sbi.ramesh.com", "blocked"], ["www.razorpay-pay-now-secure-login-page.com", "blocked"],
  ])("%s: %s", async (host, problem) => {
    await rolledBack(db, async (sql) => expect(await ok(sql, "domain_problem", [host], "postgres")).toBe(problem));
  });
});

describe("who may see and change what", () => {
  it("owners and visitors can't touch the table, the column or the Worker's functions", () =>
    rolledBack(db, async (sql) => {
      await plan(sql, SHOP, "pro");
      await goLive(sql);
      for (const who of [ANON, A]) {
        expect((await sql(who, "select * from public.shop_domains")).error).toMatch(/permission denied/);
        for (const c of [
          `domain_status('${OWNER_A}')`, `domain_choose('${OWNER_A}', '${HOST}')`, `domain_may_start('${OWNER_A}', '${HOST}')`,
          `domain_progress('${OWNER_A}', '${HOST}', 'live', '${CF}')`, `domain_disconnect('${OWNER_A}')`,
        ]) expect((await sql(who, `select public.${c}`)).error, c).toMatch(/permission denied/);
      }
      expect((await sql(A, "update public.businesses set own_domain = 'www.x.com' where id = $1", [SHOP])).error).toMatch(/permission denied/);
      expect((await sql(A, "select own_domain from public.businesses where id = $1", [SHOP])).rows).toEqual([{ own_domain: HOST }]);
      expect((await sql(A, "insert into public.businesses (owner_id, name, slug, type, own_domain) values ($1, 'x', 'xyz-x', 'shop', 'www.x.com')", [OWNER_A])).error).toMatch(/permission denied/);
    }));
});

describe("when the Pro plan ends", () => {
  it("our name and our link are back, and the domain sends visitors there", () =>
    rolledBack(db, async (sql) => {
      await plan(sql, SHOP, "pro");
      await goLive(sql);
      const order = (await placeOrder(sql, [{ product_id: ATTA, qty: 1 }])).rows[0].o.order_id;
      expect(await ok(sql, "order_for_email", [order, null])).toMatchObject({ white_label: true, domain: HOST });

      await plan(sql, SHOP, "pro", "now() - interval '1 minute'");
      expect(await shop(sql)).toMatchObject({ domain: null, white_label: false });
      expect(await ok(sql, "order_for_email", [order, null])).toMatchObject({ white_label: false, domain: null });
      expect(await ok(sql, "domain_shop", [HOST], ANON)).toEqual({ slug: "demo-kirana", pro: false });
      expect(await ok(sql, "sitemap_shops", [])).toContain("demo-kirana");
      expect((await ok(sql, "domain_disconnect", [OWNER_A])).hostname).toBeNull();
    }));
});
