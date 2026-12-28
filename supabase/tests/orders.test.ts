// Public orders (create_public_order): the total is worked out in the database from
// its own prices, whatever the request says, and the plan's order limit is applied.
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import {
  ANON,
  ATTA,
  MILK,
  OWNER_A,
  PICKLE,
  SERVICE,
  SHOP,
  WATER,
  owner,
  placeOrder,
  rolledBack,
  startDatabase,
  type Sql,
} from "./db";

let db: PGlite;
beforeAll(async () => {
  db = await startDatabase();
});

// Orders made this month straight in the database, like orders from earlier visitors.
const fillOrders = (sql: Sql, n: number) =>
  sql(
    "postgres",
    `insert into public.orders (business_id, customer_name, customer_phone, items, total_paise)
     select $1, 'Earlier buyer', (7000000000 + g)::text, '[]', 0 from generate_series(1, ${n}) g`,
    [SHOP],
  );
const ordersThisMonth = async (sql: Sql) =>
  (await sql("postgres", "select count(*)::int as n from public.orders where business_id = $1", [SHOP])).rows[0].n;

describe("order total recalculation", () => {
  it("takes names and prices from the products table, never from the request", () =>
    rolledBack(db, async (sql) => {
      const { rows, error } = await placeOrder(sql, [
        { product_id: ATTA, qty: 2, price_paise: 1, name: "Free atta" },
        { product_id: MILK, qty: 1, price_paise: 1, line_paise: 1 },
      ]);
      expect(error).toBeUndefined();
      const order = rows[0].o;
      expect(order.total_paise).toBe(2 * 25000 + 6400);
      expect(order.items).toEqual([
        { product_id: ATTA, name: "Atta 5 kg", unit: "bag", qty: 2, price_paise: 25000, line_paise: 50000 },
        { product_id: MILK, name: "Milk 1 litre", unit: "litre", qty: 1, price_paise: 6400, line_paise: 6400 },
      ]);
      const saved = await sql("postgres", "select total_paise, items from public.orders where id = $1", [order.order_id]);
      expect(saved.rows[0].total_paise).toBe(56400);
      expect(saved.rows[0].items).toEqual(order.items);
    }));

  it("adds up repeated lines for the same product", () =>
    rolledBack(db, async (sql) => {
      const order = (await placeOrder(sql, [{ product_id: WATER, qty: 2 }, { product_id: WATER, qty: 3 }])).rows[0].o;
      expect(order.items).toHaveLength(1);
      expect(order.items[0]).toMatchObject({ qty: 5, line_paise: 20000 });
      expect(order.total_paise).toBe(20000);
    }));

  it("uses the price at the moment of ordering", () =>
    rolledBack(db, async (sql) => {
      await sql(owner(OWNER_A), "update public.products set price_paise = 26000 where id = $1", [ATTA]);
      expect((await placeOrder(sql, [{ product_id: ATTA, qty: 1 }])).rows[0].o.total_paise).toBe(26000);
    }));

  it("refuses unavailable products and other businesses' products", () =>
    rolledBack(db, async (sql) => {
      expect((await placeOrder(sql, [{ product_id: PICKLE, qty: 1 }])).error).toBe("products_unavailable");
      const other = await sql(
        "postgres",
        "insert into public.products (business_id, name, price_paise) values ($1, 'Gas refill', 100) returning id",
        [SERVICE],
      );
      const r = await placeOrder(sql, [{ product_id: ATTA, qty: 1 }, { product_id: other.rows[0].id, qty: 1 }]);
      expect(r.error).toBe("products_unavailable");
      expect(await ordersThisMonth(sql)).toBe(1); // only the seed order
    }));

  it.each([
    ["no lines", []],
    ["51 lines", Array.from({ length: 51 }, () => ({ product_id: ATTA, qty: 1 }))],
    ["quantity 0", [{ product_id: ATTA, qty: 0 }]],
    ["quantity 100", [{ product_id: ATTA, qty: 100 }]],
    ["100 in total for one product", [{ product_id: ATTA, qty: 50 }, { product_id: ATTA, qty: 50 }]],
    ["a negative quantity", [{ product_id: ATTA, qty: -1 }]],
    ["a fraction", [{ product_id: ATTA, qty: 1.5 }]],
    ["no quantity", [{ product_id: ATTA }]],
    ["a product id that is not a uuid", [{ product_id: "atta", qty: 1 }]],
    ["a line that is not an object", ["atta"]],
    ["not a list", { product_id: ATTA, qty: 1 }],
  ])("refuses %s", (_what, items) =>
    rolledBack(db, async (sql) => {
      expect((await placeOrder(sql, items)).error).toBe("bad_items");
    }),
  );

  it("refuses closed shops, service businesses and unknown links", () =>
    rolledBack(db, async (sql) => {
      const items = [{ product_id: ATTA, qty: 1 }];
      expect((await placeOrder(sql, items, { slug: "demo-cooling" })).error).toBe("shop_not_found");
      expect((await placeOrder(sql, items, { slug: "no-such-shop" })).error).toBe("shop_not_found");
      await sql("postgres", "update public.businesses set is_open = false where id = $1", [SHOP]);
      expect((await placeOrder(sql, items)).error).toBe("shop_closed");
    }));

  it("returns the first order for a repeated request, but only to the same phone", () =>
    rolledBack(db, async (sql) => {
      const requestId = "0b6f4d1e-0000-4000-8000-000000000001";
      const first = (await placeOrder(sql, [{ product_id: ATTA, qty: 1 }], { requestId, phone: "9822222222" })).rows[0].o;
      const again = await placeOrder(sql, [{ product_id: MILK, qty: 9 }], { requestId, phone: "9822222222" });
      expect(again.rows[0].o.order_id).toBe(first.order_id);
      expect(again.rows[0].o.total_paise).toBe(25000);
      const stranger = await placeOrder(sql, [{ product_id: ATTA, qty: 1 }], { requestId, phone: "9833333333" });
      expect(stranger.error).toBe("request_reused");
      expect(await ordersThisMonth(sql)).toBe(2);
    }));

  it("takes at most 5 orders an hour from one phone number", () =>
    rolledBack(db, async (sql) => {
      for (let i = 0; i < 5; i++) expect((await placeOrder(sql, [{ product_id: ATTA, qty: 1 }])).error).toBeUndefined();
      expect((await placeOrder(sql, [{ product_id: ATTA, qty: 1 }])).error).toBe("too_many_orders");
    }));

  it("can only be called by the Worker", () =>
    rolledBack(db, async (sql) => {
      const call = "select public.create_public_order('demo-kirana', gen_random_uuid(), '[]', 'x', '9811111111', '')";
      expect((await sql(ANON, call)).error).toMatch(/permission denied for function create_public_order/);
      expect((await sql(owner(OWNER_A), call)).error).toMatch(/permission denied for function create_public_order/);
    }));
});

describe("order limit errors", () => {
  it("refuses the 31st order of the month on the free plan with order_limit_reached", () =>
    rolledBack(db, async (sql) => {
      await fillOrders(sql, 29); // + the seed order = 30
      const r = await placeOrder(sql, [{ product_id: ATTA, qty: 1 }]);
      expect(r.error).toBe("order_limit_reached");
      expect(await ordersThisMonth(sql)).toBe(30);
    }));

  it("gives a slot back when the owner cancels an order, and counts it again if un-cancelled", () =>
    rolledBack(db, async (sql) => {
      await fillOrders(sql, 29);
      const cancel = await sql(
        owner(OWNER_A),
        "update public.orders set status = 'cancelled' where business_id = $1 and customer_name = 'Earlier buyer' and customer_phone = '7000000001'",
        [SHOP],
      );
      expect(cancel.affected).toBe(1);
      expect((await placeOrder(sql, [{ product_id: ATTA, qty: 1 }])).error).toBeUndefined();
      const back = await sql(owner(OWNER_A), "update public.orders set status = 'new' where status = 'cancelled' and business_id = $1", [
        SHOP,
      ]);
      expect(back.error).toBe("Plan limit reached: the free plan allows 30 orders per month. Upgrade your plan to add more.");
    }));

  it("keeps a full month's normal work going: status changes are never blocked", () =>
    rolledBack(db, async (sql) => {
      await fillOrders(sql, 29);
      const r = await sql(owner(OWNER_A), "update public.orders set status = 'delivered' where business_id = $1", [SHOP]);
      expect(r).toMatchObject({ affected: 30, error: undefined });
    }));

  it("has no monthly order limit on Lite, and free limits again once Lite has ended", () =>
    rolledBack(db, async (sql) => {
      await fillOrders(sql, 29);
      await sql("postgres", "update public.businesses set plan = 'lite', plan_expires_at = now() + interval '1 day' where id = $1", [SHOP]);
      expect((await placeOrder(sql, [{ product_id: ATTA, qty: 1 }])).error).toBeUndefined();
      await sql("postgres", "update public.businesses set plan_expires_at = now() - interval '1 second' where id = $1", [SHOP]);
      expect((await placeOrder(sql, [{ product_id: ATTA, qty: 1 }], { phone: "9844444444" })).error).toBe("order_limit_reached");
    }));

  it("still takes the order when the customer list is full, without saving the customer", () =>
    rolledBack(db, async (sql) => {
      await sql(
        "postgres",
        "insert into public.customers (business_id, name, phone) select $1, 'c' || g, (7100000000 + g)::text from generate_series(1, 47) g",
        [SHOP],
      );
      const order = (await placeOrder(sql, [{ product_id: ATTA, qty: 1 }], { phone: "9855555555" })).rows[0]?.o;
      expect(order?.total_paise).toBe(25000);
      const saved = await sql("postgres", "select customer_id from public.orders where id = $1", [order.order_id]);
      expect(saved.rows[0].customer_id).toBeNull();
    }));

  it("still takes the order when the free plan's reminder ceiling is full", () =>
    rolledBack(db, async (sql) => {
      await sql("postgres", "alter table public.due_items disable trigger due_items_plan_limit");
      await sql(
        "postgres",
        `insert into public.due_items (business_id, customer_id, kind, title, due_date)
         select $1, 'a0000000-0000-4000-8000-000000000002', 'custom', 'Filler', current_date from generate_series(1, 9998)`,
        [SHOP],
      );
      await sql("postgres", "alter table public.due_items enable trigger due_items_plan_limit");
      const r = await placeOrder(sql, [{ product_id: ATTA, qty: 1 }], { phone: "9866666666" });
      expect(r.error).toBeUndefined();
      const due = await sql("postgres", "select count(*)::int as n from public.due_items where business_id = $1", [SHOP]);
      expect(due.rows[0].n).toBe(10000);
    }));
});
