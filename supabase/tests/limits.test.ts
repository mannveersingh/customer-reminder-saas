// Plan limits are database triggers, so they hold for the app, API clients and the Worker.
// The error text is shown to the owner as it is (apps/web/src/lib/errors.ts).
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { OWNER_A, SHOP, SHOP_CUSTOMER, WORKER, owner, rolledBack, startDatabase, type Sql } from "./db";

let db: PGlite;
beforeAll(async () => {
  db = await startDatabase();
});

const A = owner(OWNER_A);
const setPlan = (sql: Sql, plan: string, expires: string | null) =>
  sql("postgres", "update public.businesses set plan = $1, plan_expires_at = $2::timestamptz where id = $3", [plan, expires, SHOP]);
const DAY_AHEAD = new Date(Date.now() + 86_400_000).toISOString();
const DAY_AGO = new Date(Date.now() - 86_400_000).toISOString();

const addCustomers = (sql: Sql, from: number, to: number) =>
  sql(
    A,
    `insert into public.customers (business_id, name, phone)
     select $1, 'Customer ' || g, (7000000000 + g)::text from generate_series(${from}, ${to}) g`,
    [SHOP],
  );
const addProducts = (sql: Sql, n: number) =>
  sql(A, `insert into public.products (business_id, name, price_paise) select $1, 'Product ' || g, 100 from generate_series(1, ${n}) g`, [
    SHOP,
  ]);
const count = async (sql: Sql, table: string) =>
  (await sql("postgres", `select count(*)::int as n from public.${table} where business_id = $1`, [SHOP])).rows[0].n;

describe("plan limit error handling", () => {
  it("free plan: the 51st customer is refused with a message for the owner", () =>
    rolledBack(db, async (sql) => {
      expect((await addCustomers(sql, 1, 47)).error).toBeUndefined(); // 3 in the seed + 47 = 50
      expect((await addCustomers(sql, 48, 48)).error).toBe(
        "Plan limit reached: the free plan allows 50 customers. Upgrade your plan to add more.",
      );
      expect(await count(sql, "customers")).toBe(50);
    }));

  it("free plan: the 21st product is refused", () =>
    rolledBack(db, async (sql) => {
      expect((await addProducts(sql, 16)).error).toBeUndefined(); // 4 in the seed + 16 = 20
      expect((await addProducts(sql, 1)).error).toBe(
        "Plan limit reached: the free plan allows 20 products. Upgrade your plan to add more.",
      );
    }));

  it("one request over the limit saves nothing", () =>
    rolledBack(db, async (sql) => {
      expect((await addCustomers(sql, 1, 60)).error).toMatch(/^Plan limit reached/);
      expect(await count(sql, "customers")).toBe(3);
    }));

  it("still lets the owner edit a customer at the limit (upsert of an existing one)", () =>
    rolledBack(db, async (sql) => {
      await addCustomers(sql, 1, 47);
      const r = await sql(
        A,
        `insert into public.customers (business_id, name, phone) values ($1, 'Ramesh K', '9000000101')
         on conflict (business_id, phone) do update set name = excluded.name`,
        [SHOP],
      );
      expect(r).toMatchObject({ affected: 1, error: undefined });
    }));

  it("Lite allows 500 customers and 200 products; Pro has no limit", () =>
    rolledBack(db, async (sql) => {
      await setPlan(sql, "lite", DAY_AHEAD);
      expect((await addCustomers(sql, 1, 497)).error).toBeUndefined();
      expect((await addCustomers(sql, 498, 498)).error).toBe(
        "Plan limit reached: the lite plan allows 500 customers. Upgrade your plan to add more.",
      );
      expect((await addProducts(sql, 196)).error).toBeUndefined();
      expect((await addProducts(sql, 1)).error).toMatch(/the lite plan allows 200 products/);
      await setPlan(sql, "pro", DAY_AHEAD);
      expect((await addCustomers(sql, 498, 700)).error).toBeUndefined();
      expect((await addProducts(sql, 100)).error).toBeUndefined();
    }));

  it("an ended plan gets the free limits, and nothing is deleted or locked", () =>
    rolledBack(db, async (sql) => {
      await setPlan(sql, "lite", DAY_AHEAD);
      await addCustomers(sql, 1, 97); // 100 customers
      await setPlan(sql, "lite", DAY_AGO);
      expect((await addCustomers(sql, 98, 98)).error).toMatch(/the free plan allows 50 customers/);
      expect(await count(sql, "customers")).toBe(100);
      const edit = await sql(A, "update public.customers set notes = 'still here' where business_id = $1", [SHOP]);
      expect(edit).toMatchObject({ affected: 100, error: undefined });
    }));

  it("applies to the Worker (service_role) too", () =>
    rolledBack(db, async (sql) => {
      await addCustomers(sql, 1, 47);
      const r = await sql(WORKER, "insert into public.customers (business_id, name, phone) values ($1, 'x', '7999999999')", [SHOP]);
      expect(r.error).toMatch(/^Plan limit reached: the free plan allows 50 customers/);
    }));

  it("can't be multiplied with a second business: one business per account", () =>
    rolledBack(db, async (sql) => {
      const second = await sql(A, "insert into public.businesses (owner_id, name, slug, type) values ($1, 'Second', 'second-shop', 'shop')", [
        OWNER_A,
      ]);
      expect(second.error).toMatch(/businesses_one_per_owner/);
    }));
});

describe("free plan ceilings on reminders, machines, jobs and payments", () => {
  // Fills the table to exactly `limit` rows with the limit trigger off, then adds one more.
  async function oneOver(sql: Sql, table: string, limit: number, row: string) {
    await sql("postgres", `alter table public.${table} disable trigger ${table}_plan_limit`);
    const have = await count(sql, table);
    await sql("postgres", `insert into public.${table} ${row.replace("$n", String(limit - have))}`, [SHOP, SHOP_CUSTOMER]);
    await sql("postgres", `alter table public.${table} enable trigger ${table}_plan_limit`);
    expect(await count(sql, table)).toBe(limit);
    return sql(A, `insert into public.${table} ${row.replace("$n", "1")}`, [SHOP, SHOP_CUSTOMER]);
  }
  const ROWS: [string, number, string, string][] = [
    ["due_items", 10000, "reminders", "(business_id, customer_id, kind, title, due_date) select $1, $2, 'custom', 'x', current_date from generate_series(1, $n)"],
    ["assets", 500, "machines", "(business_id, customer_id, type) select $1, $2, 'AC' from generate_series(1, $n)"],
    ["jobs", 2000, "jobs", "(business_id, customer_id, title) select $1, $2, 'Service' from generate_series(1, $n)"],
    ["payments", 5000, "payments", "(business_id, customer_id, amount_paise, method) select $1, $2, 100, 'cash' from generate_series(1, $n)"],
  ];

  it.each(ROWS)("%s: refused after %i on the free plan", (table, limit, what, row) =>
    rolledBack(db, async (sql) => {
      expect((await oneOver(sql, table, limit, row)).error).toBe(
        `Plan limit reached: the free plan allows ${limit} ${what}. Upgrade your plan to add more.`,
      );
    }),
  );

  it.each(ROWS)("%s: no ceiling on a paid plan", (table, limit, _what, row) =>
    rolledBack(db, async (sql) => {
      await setPlan(sql, "lite", DAY_AHEAD);
      expect((await oneOver(sql, table, limit, row)).error).toBeUndefined();
    }),
  );
});
