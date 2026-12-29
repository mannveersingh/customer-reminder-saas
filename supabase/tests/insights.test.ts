// 0011 and the link rules of 0010: visits, the daily lists, reports, shop page fields, links.
import type { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { ANON, ATTA, MILK, OWNER_A, OWNER_B, SERVICE, SERVICE_CUSTOMER, SHOP, SHOP_CUSTOMER, WORKER, owner, placeOrder, rolledBack, startDatabase, type Sql } from "./db";

let db: PGlite;
beforeAll(async () => {
  db = await startDatabase();
});

const A = owner(OWNER_A);
const B = owner(OWNER_B);
const V1 = "c0000000-0000-4000-8000-000000000001";
const V2 = "c0000000-0000-4000-8000-000000000002";
const visit = (sql: Sql, visitor: string, product: string | null = null, shop = SHOP) =>
  sql(WORKER, "select public.record_visit($1, $2, $3)", [shop, visitor, product]);
const daysAgo = (sql: Sql, days: number) =>
  sql("postgres", "update public.shop_visits set day = day - $1::int, created_at = created_at - make_interval(days => $1::int)", [days]);
const activity = async (sql: Sql, who = A) => (await sql(who, "select public.shop_activity($1) as a", [SHOP])).rows[0]?.a;

describe("visits", () => {
  it("counts each visitor once a day, repeat visitors, and the products they opened", () =>
    rolledBack(db, async (sql) => {
      await visit(sql, V1);
      await visit(sql, V1, ATTA);
      await daysAgo(sql, 2);
      for (const [v, p] of [[V1, null], [V1, null], [V2, null], [V1, ATTA], [V1, ATTA], [V2, ATTA], [V2, MILK]] as const) await visit(sql, v, p);
      const a = await activity(sql);
      expect(a).toMatchObject({ today: 2, today_repeats: 1, visitors: 2, repeats: 1 });
      expect(a.products.map((p: { name: string; viewers: number }) => [p.name, p.viewers])).toEqual([["Atta 5 kg", 2], ["Milk 1 litre", 1]]);
      expect(a.days).toHaveLength(7);
      expect(a.days.map((d: { visitors: number }) => d.visitors)).toEqual([0, 0, 0, 0, 1, 0, 2]);
    }));

  it("nobody reads the rows, and another shop gets nothing", () =>
    rolledBack(db, async (sql) => {
      await visit(sql, V1);
      for (const who of [A, B, ANON, WORKER]) {
        for (const t of ["shop_visits", "shop_daily", "product_daily"]) {
          expect((await sql(who, `select * from public.${t}`)).error, t).toMatch(/permission denied/);
        }
      }
      expect((await sql(B, "select public.shop_activity($1)", [SHOP])).error).toBe("Not allowed");
      expect((await sql(A, "select public.record_visit($1, $2)", [SHOP, V1])).error).toMatch(/permission denied/);
      expect((await sql(A, "select public.daily_cleanup()")).error).toMatch(/permission denied/);
    }));

  it("ignores an unknown shop and a product of another shop", () =>
    rolledBack(db, async (sql) => {
      expect((await visit(sql, V1, null, V2)).error).toBeUndefined();
      expect((await visit(sql, V1, ATTA, SERVICE)).error).toBeUndefined();
      expect((await sql("postgres", "select count(*)::int as n from public.shop_visits")).rows[0].n).toBe(0);
    }));

  it("knows the customer only after an order, and forgets on STOP", () =>
    rolledBack(db, async (sql) => {
      await visit(sql, V1);
      const last = async (who = A) => (await sql(who, "select public.customer_last_visit($1) as t", [SHOP_CUSTOMER])).rows[0].t;
      expect(await last()).toBeNull();
      const order = (await placeOrder(sql, [{ product_id: MILK, qty: 1 }], { phone: "9000000101" })).rows[0].o.order_id;
      await sql(WORKER, "select public.link_visitor($1, $2)", [order, V1]);
      expect(await last()).not.toBeNull();
      expect(await last(B)).toBeNull();
      await visit(sql, V1, ATTA); // the same browser later: still known
      expect((await sql("postgres", "select count(*)::int as n from public.shop_visits where customer_id = $1", [SHOP_CUSTOMER])).rows[0].n).toBe(2);
      await sql(A, "update public.customers set opt_out_reminders = true where id = $1", [SHOP_CUSTOMER]);
      expect((await sql("postgres", "select count(*)::int as n from public.shop_visits where customer_id is not null")).rows[0].n).toBe(0);
      await sql(WORKER, "select public.link_visitor($1, $2)", [order, V1]);
      expect(await last()).toBeNull();
    }));

  it("keeps only daily counts after 90 days", () =>
    rolledBack(db, async (sql) => {
      await visit(sql, V1);
      await daysAgo(sql, 1);
      await visit(sql, V1);
      await visit(sql, V2);
      await visit(sql, V2, ATTA);
      await daysAgo(sql, 91);
      await visit(sql, V1);
      const done = (await sql(WORKER, "select public.daily_cleanup() as r")).rows[0].r;
      expect(done.visits).toBe(4);
      expect((await sql("postgres", "select visitors, repeats from public.shop_daily order by day")).rows).toEqual([
        { visitors: 1, repeats: 0 },
        { visitors: 2, repeats: 1 },
      ]);
      expect((await sql("postgres", "select viewers from public.product_daily")).rows).toEqual([{ viewers: 1 }]);
      expect((await sql("postgres", "select count(*)::int as n from public.shop_visits")).rows[0].n).toBe(1);
    }));
});

describe("the daily lists", () => {
  const orderDaysAgo = (sql: Sql, days: number) =>
    // stamp_order_created_at() keeps created_at on update, so the trigger is off for this
    sql("postgres", "select set_config('session_replication_role', 'replica', true)").then(async () => {
      await sql("postgres", "update public.orders set created_at = now() - make_interval(days => $1)", [days]);
      await sql("postgres", "select set_config('session_replication_role', 'origin', true)");
    });
  const udhaar = async (sql: Sql, who = A) => (await sql(who, "select name, balance_paise::int as b, old_paise::int as o from public.old_udhaar($1)", [SHOP])).rows;
  const lapsed = async (sql: Sql, who = A) => (await sql(who, "select name, orders::int as n from public.lapsed_customers($1)", [SHOP])).rows;
  const clearDues = (sql: Sql) => sql("postgres", "delete from public.due_items where business_id = $1", [SHOP]);

  it("old udhaar: only what is older than 7 days and still unpaid", () =>
    rolledBack(db, async (sql) => {
      await clearDues(sql);
      expect(await udhaar(sql)).toEqual([]); // delivered today
      await orderDaysAgo(sql, 8);
      expect(await udhaar(sql)).toEqual([{ name: "Ramesh Kumar", b: 37800, o: 37800 }]);
      expect(await udhaar(sql, B)).toEqual([]);
      const pay = (paise: number) => sql(A, "insert into public.payments (business_id, customer_id, amount_paise, method) values ($1, $2, $3, 'cash')", [SHOP, SHOP_CUSTOMER, paise]);
      await pay(30000);
      expect(await udhaar(sql)).toEqual([{ name: "Ramesh Kumar", b: 7800, o: 7800 }]);
      await pay(7800);
      expect(await udhaar(sql)).toEqual([]);
    }));

  it("not twice in a week, and never after STOP", () =>
    rolledBack(db, async (sql) => {
      await orderDaysAgo(sql, 40);
      expect(await udhaar(sql)).toEqual([]); // the seed's payment reminder is due today: already on the list
      expect(await lapsed(sql)).toEqual([]);
      await clearDues(sql);
      expect(await udhaar(sql)).toHaveLength(1);
      expect(await lapsed(sql)).toEqual([{ name: "Ramesh Kumar", n: 1 }]);
      expect(await lapsed(sql, B)).toEqual([]);
      // What the app saves after "Haan, bheja".
      const sent = (kind: string) =>
        sql(A, "insert into public.due_items (business_id, customer_id, kind, title, due_date, status, sent_at) values ($1, $2, $3, 'x', current_date, 'done', now())", [SHOP, SHOP_CUSTOMER, kind]);
      expect((await sent("payment")).error).toBeUndefined();
      expect(await udhaar(sql)).toEqual([]);
      expect(await lapsed(sql)).toEqual([]);
      await clearDues(sql);
      await sql(A, "update public.customers set opt_out_reminders = true where id = $1", [SHOP_CUSTOMER]);
      expect(await udhaar(sql)).toEqual([]);
      expect(await lapsed(sql)).toEqual([]);
    }));

  it("a customer who ordered 29 days ago is not lapsed", () =>
    rolledBack(db, async (sql) => {
      await clearDues(sql);
      await orderDaysAgo(sql, 29);
      expect(await lapsed(sql)).toEqual([]);
      await orderDaysAgo(sql, 30);
      expect(await lapsed(sql)).toHaveLength(1);
    }));
});

describe("the month report", () => {
  const report = async (sql: Sql, who = A) => (await sql(who, "select public.month_report($1, (now() at time zone 'Asia/Kolkata')::date) as r", [SHOP])).rows[0].r;

  it("adds up sales, products, repeat customers and orders after a reminder", () =>
    rolledBack(db, async (sql) => {
      await placeOrder(sql, [{ product_id: MILK, qty: 3 }], { phone: "9811111111" });
      let r = await report(sql);
      expect(r).toMatchObject({ orders: 2, orders_paise: 37800 + 19200, buyers: 2, repeat_buyers: 0, came_back: 0 });
      expect(r.products[0]).toEqual({ name: "Milk 1 litre", qty: 5, paise: 32000 });
      expect(r.months).toHaveLength(6);
      expect(r.months[5].paise).toBe(57000);
      await sql("postgres", "update public.due_items set status = 'sent' where customer_id = $1 and kind = 'payment'", [SHOP_CUSTOMER]);
      await sql("postgres", "update public.due_items set sent_at = now() - interval '1 day' where customer_id = $1 and kind = 'payment'", [SHOP_CUSTOMER]);
      await placeOrder(sql, [{ product_id: ATTA, qty: 1 }], { phone: "9000000101" });
      r = await report(sql);
      expect(r).toMatchObject({ orders: 3, buyers: 2, repeat_buyers: 1 });
      expect(r.came_back).toBeGreaterThanOrEqual(1);
    }));

  it("is empty for anyone else", () =>
    rolledBack(db, async (sql) => {
      expect(await report(sql, B)).toMatchObject({ orders: 0, orders_paise: 0, received_paise: 0, reminders_sent: 0, products: [] });
      expect((await sql(B, "select * from public.customer_last_visit($1)", [SERVICE_CUSTOMER])).error).toBeUndefined();
    }));
});

describe("the shop page's details", () => {
  const set = (sql: Sql, column: string, value: unknown, who = A) => sql(who, `update public.businesses set ${column} = $1 where id = $2`, [value, SHOP]);

  it.each([
    ["instagram_url", "https://www.instagram.com/sharma.kirana/"],
    ["facebook_url", "https://m.facebook.com/sharmakirana"],
    ["youtube_url", "https://youtube.com/@sharmakirana"],
    ["x_url", "https://x.com/sharma_kirana"],
    ["maps_url", "https://maps.app.goo.gl/AbCd1234"],
    ["maps_url", "https://www.google.com/maps/place/Sharma/@18.5,73.8,17z"],
    ["theme", "blue"],
    ["pincode", "411038"],
  ])("accepts %s %s", (column, value) =>
    rolledBack(db, async (sql) => {
      expect(await set(sql, column, value)).toMatchObject({ affected: 1, error: undefined });
      expect((await sql(ANON, "select public.public_shop('demo-kirana') as s")).rows[0].s[column]).toBe(value);
    }),
  );

  it.each([
    ["instagram_url", "javascript:alert(1)"],
    ["instagram_url", "https://instagram.com.evil.com/x"],
    ["instagram_url", "https://evil.com/instagram.com/x"],
    ["instagram_url", "http://instagram.com/x"],
    ["facebook_url", "https://facebook.com@evil.com/x"],
    ["youtube_url", "https://notyoutube.com/x"],
    ["x_url", "https://max.com/x"],
    ["maps_url", "https://www.google.com/url?q=https://evil.com"],
    ["maps_url", "data:text/html,x"],
    ["theme", "url(x)"],
    ["pincode", "012345"],
    ["owner_photo_path", `${SERVICE}/${V1}.webp`],
    ["lat", 12.5], // without lng
  ])("refuses %s %s", (column, value) =>
    rolledBack(db, async (sql) => {
      expect((await set(sql, column, value)).error).toMatch(/_check"/);
    }),
  );

  it("the crossed-out price is higher than the price, and orders use the price", () =>
    rolledBack(db, async (sql) => {
      expect((await sql(A, "update public.products set mrp_paise = 25000 where id = $1", [ATTA])).error).toMatch(/products_mrp_check/);
      expect((await sql(A, "update public.products set mrp_paise = 30000, category = 'Atta', food_type = 'veg' where id = $1", [ATTA])).error).toBeUndefined();
      expect((await placeOrder(sql, [{ product_id: ATTA, qty: 1 }])).rows[0].o.total_paise).toBe(25000);
    }));
});

describe("changing the link", () => {
  const change = (sql: Sql, slug: string, who = A) => sql(who, "update public.businesses set slug = $1 where owner_id = auth.uid()", [slug]);
  const check = async (sql: Sql, slug: string, who = A) => (await sql(who, "select public.slug_check($1) as c", [slug])).rows[0].c;

  it("the old link opens the shop and takes orders", () =>
    rolledBack(db, async (sql) => {
      expect((await change(sql, "ramesh-kirana")).error).toBeUndefined();
      const shop = async (slug: string) => (await sql(ANON, "select public.public_shop($1) as s", [slug])).rows[0].s;
      expect(await shop("demo-kirana")).toMatchObject({ id: SHOP, slug: "ramesh-kirana" });
      expect(await shop("never-was")).toBeNull();
      const order = await sql(WORKER, "select public.create_public_order('demo-kirana', gen_random_uuid(), $1::jsonb, 'X', '9811111111', '', null) as o", [
        JSON.stringify([{ product_id: ATTA, qty: 1 }]),
      ]);
      expect(order.error).toBeUndefined();
      expect(await check(sql, "demo-kirana", B)).toBe("taken");
      expect((await change(sql, "demo-kirana", B)).error).toMatch(/already taken/);
    }));

  it("once in 30 days; support can allow one more", () =>
    rolledBack(db, async (sql) => {
      await change(sql, "link-one");
      expect((await change(sql, "link-two")).error).toMatch(/^Link mahine mein ek hi baar/);
      expect((await sql(A, "select public.admin_allow_link_change($1)", [SHOP])).error).toBe("Admin only");
      await sql("postgres", "update public.profiles set role = 'admin' where id = $1", [OWNER_B]);
      expect((await sql(B, "select public.admin_allow_link_change($1)", [SHOP])).error).toBeUndefined();
      expect((await change(sql, "link-two")).error).toBeUndefined();
      await sql("postgres", "update public.businesses set slug_changed_at = now() - interval '31 days'");
      expect((await change(sql, "demo-kirana")).error).toBeUndefined(); // back to its own first link
      const log = (await sql(A, "select action, who from public.business_activity($1)", [SHOP])).rows;
      expect(log.filter((r) => r.action === "link_changed")).toHaveLength(3);
      expect(log.find((r) => r.action === "link_change_allowed")?.who).toBeNull();
    }));

  it("the live check gives the reason", () =>
    rolledBack(db, async (sql) => {
      for (const [slug, reason] of [
        ["ramesh-kirana", "ok"],
        ["demo-kirana", "yours"],
        ["demo-cooling", "taken"],
        ["ab", "length"],
        ["a".repeat(31), "length"],
        ["Ramesh", "format"],
        ["a--b", "format"],
        ["pricing", "reserved"],
        ["linkifykart-support", "blocked"],
        ["pay-tm-help", "blocked"],
        ["sbi-kyc", "blocked"],
        ["ch-utiya", "blocked"],
        ["brandi-store", "ok"],
        ["shital-sweets", "ok"],
      ]) {
        expect(await check(sql, slug), slug).toBe(reason);
      }
    }));

  it("has every reserved word of the app", () =>
    rolledBack(db, async (sql) => {
      const code = readFileSync(new URL("../../apps/web/src/lib/validation.ts", import.meta.url), "utf8");
      const words = [.../RESERVED_SLUGS = \[(.*?)\]/s.exec(code)![1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
      expect(words.length).toBeGreaterThan(50);
      const source = (await sql("postgres", "select prosrc as s from pg_proc where proname = 'slug_problem'")).rows[0].s as string;
      const inDb = [...source.slice(0, source.indexOf("'reserved'")).matchAll(/'([a-z][a-z-]+)'/g)].map((m) => m[1]).filter((w) => !["format", "length"].includes(w));
      expect(inDb.sort()).toEqual([...words].sort());
    }));

  it("a long link from before stays, and only its owner's other changes are saved", () =>
    rolledBack(db, async (sql) => {
      const long = "a-very-long-link-from-the-first-app-version";
      expect((await sql("postgres", "update public.businesses set slug = $1 where id = $2", [long, SHOP])).error).toBeUndefined();
      expect((await sql(A, "update public.businesses set slug = $1, city = 'Pune' where id = $2", [long, SHOP])).error).toBeUndefined();
    }));
});

it("running 0010 and 0011 again changes nothing and doesn't fail", async () => {
  const again = await startDatabase();
  for (const file of ["0010_staff_links.sql", "0011_shop_insights.sql"]) {
    await again.exec(readFileSync(new URL(`../migrations/${file}`, import.meta.url), "utf8"));
  }
});
