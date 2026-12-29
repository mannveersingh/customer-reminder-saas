// Online payments with the shop's own Razorpay account, shop profile, sitemap and dashboard
// numbers (0009).
import type { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { ANON, ATTA, OWNER_A, OWNER_B, SERVICE, SHOP, SHOP_CUSTOMER, WORKER, owner, placeOrder, rolledBack, startDatabase, type Sql } from "./db";

let db: PGlite;
beforeAll(async () => {
  db = await startDatabase();
});

const A = owner(OWNER_A);
const LIVE = "rzp_live_AbCdEf123456";
const TEST = "rzp_test_AbCdEf123456";
const ENC = "v1.aaaa.bbbb";
const PAY = "pay_AAAAAAAAAAAAAA";
const RZP = "order_AAAAAAAAAAAAAA";

const one = async (sql: Sql, call: string, params: unknown[] = []) => {
  const r = await sql(WORKER, `select public.${call} as r`, params);
  if (r.error) throw new Error(r.error);
  return r.rows[0].r;
};
const newOrder = async (sql: Sql, phone = "9811111111") =>
  (await placeOrder(sql, [{ product_id: ATTA, qty: 1 }], { phone })).rows[0].o.order_id as string;
const connect = (sql: Sql, key = LIVE, who = OWNER_A) => one(sql, "gateway_connect($1, $2, $3, $4)", [who, key, ENC, ENC]);
const start = (sql: Sql, order: string, id = RZP, key = LIVE, amount = 25000) =>
  one(sql, "gateway_save_order($1, $2, $3, $4)", [order, key, id, amount]);
const confirm = (sql: Sql, event: string | null, { id = RZP, pay = PAY, amount = 25000, business = SHOP } = {}) =>
  one(sql, "gateway_confirm($1, $2, $3, $4, $5)", [business, event, id, pay, amount]);
const read = async (sql: Sql, id: string) => (await sql("postgres", "select * from public.orders where id = $1", [id])).rows[0];
const paid = async (sql: Sql, id: string) =>
  (await sql("postgres", "select amount_paise, method, note from public.payments where order_id = $1", [id])).rows;
const shop = async (sql: Sql) => (await sql(ANON, "select public.public_shop('demo-kirana') as s")).rows[0].s;

describe("connecting Razorpay", () => {
  it("is off until the owner finishes, and is written to the audit log", () =>
    rolledBack(db, async (sql) => {
      expect(await one(sql, "gateway_status($1)", [OWNER_A])).toMatchObject({ connected: false, active: false });
      const status = await connect(sql);
      expect(status).toMatchObject({ business_id: SHOP, connected: true, active: false, test: false, key_hint: "rzp_live_…3456" });
      expect(JSON.stringify(status)).not.toContain(ENC); // no secret, not even encrypted
      expect((await shop(sql)).online_payment).toBeNull();
      expect((await sql(WORKER, "select public.gateway_for_order($1)", [await newOrder(sql)])).error).toBe("gateway_off");

      expect((await one(sql, "gateway_activate($1)", [OWNER_A])).active).toBe(true);
      expect((await shop(sql)).online_payment).toBe("live");
      expect((await one(sql, "gateway_new_webhook_secret($1, $2)", [OWNER_A, "v1.cc.dd"])).active).toBe(false);
      expect((await one(sql, "gateway_disconnect($1)", [OWNER_A])).connected).toBe(false);
      expect((await shop(sql)).online_payment).toBeNull();

      const log = await sql("postgres", "select actor_id, action, details from public.audit_log where action like 'payment_gateway%' order by action");
      expect(log.rows.map((r) => r.action)).toEqual(["payment_gateway_activated", "payment_gateway_connected", "payment_gateway_disconnected"]);
      expect(log.rows.every((r) => r.actor_id === OWNER_A)).toBe(true);
      expect(JSON.stringify(log.rows)).not.toMatch(/v1\.|AbCdEf/);
    }));

  it("another owner's connection is never touched", () =>
    rolledBack(db, async (sql) => {
      await connect(sql);
      expect((await one(sql, "gateway_disconnect($1)", [OWNER_B])).connected).toBe(false);
      expect((await one(sql, "gateway_status($1)", [OWNER_A])).connected).toBe(true);
      expect((await sql(WORKER, "select public.gateway_activate($1)", [OWNER_B])).error).toBe("not_connected");
    }));

  it("refuses secrets that are not encrypted, and wrong key ids", () =>
    rolledBack(db, async (sql) => {
      const plain = await sql(WORKER, "select public.gateway_connect($1, $2, 'plain-secret', $3)", [OWNER_A, LIVE, ENC]);
      expect(plain.error).toMatch(/key_secret_enc_check/);
      expect((await sql(WORKER, "select public.gateway_connect($1, 'abc', $2, $2)", [OWNER_A, ENC])).error).toMatch(/key_id_check/);
    }));

  it("owners and visitors can't read the tables or call the functions", () =>
    rolledBack(db, async (sql) => {
      await connect(sql);
      for (const who of [ANON, A]) {
        for (const table of ["payment_gateways", "gateway_payments", "gateway_events"]) {
          expect((await sql(who, `select * from public.${table}`)).error, table).toMatch(/permission denied/);
        }
        for (const call of [
          `gateway_status('${OWNER_A}')`,
          `gateway_connect('${OWNER_A}', '${LIVE}', '${ENC}', '${ENC}')`,
          `gateway_new_webhook_secret('${OWNER_A}', '${ENC}')`,
          `gateway_activate('${OWNER_A}')`,
          `gateway_disconnect('${OWNER_A}')`,
          `gateway_for_order('${SHOP}')`,
          `gateway_save_order('${SHOP}', '${LIVE}', '${RZP}', 100)`,
          `gateway_for_webhook('${SHOP}')`,
          `gateway_confirm('${SHOP}', null, '${RZP}', '${PAY}', 25000)`,
          "sitemap_shops()",
        ]) {
          expect((await sql(who, `select public.${call}`)).error, call).toMatch(/permission denied/);
        }
      }
      expect((await sql(A, "update public.orders set gateway_payment_id = 'pay_AAAAAAAAAAAAAA'")).error).toMatch(/permission denied/);
    }));
});

describe("a payment from Razorpay", () => {
  it("marks the order verified, records the money once and moves udhaar", () =>
    rolledBack(db, async (sql) => {
      await connect(sql);
      await one(sql, "gateway_activate($1)", [OWNER_A]);
      const id = await newOrder(sql);
      await sql(A, "update public.orders set status = 'delivered' where id = $1", [id]);
      const { customer_id } = await read(sql, id);
      const balance = async () =>
        Number((await sql(A, "select balance_paise from public.customer_summary where customer_id = $1", [customer_id])).rows[0].balance_paise);
      expect(await balance()).toBe(25000);

      expect(await one(sql, "gateway_for_order($1)", [id])).toMatchObject({ due_paise: 25000, blocked: null, open: [], test: false });
      await start(sql, id);
      expect((await one(sql, "gateway_for_order($1)", [id])).open).toEqual([{ id: RZP, amount_paise: 25000 }]);

      expect(await confirm(sql, "evt_1")).toEqual({ result: "paid", order_id: id });
      expect(await read(sql, id)).toMatchObject({ payment_claim: "verified", payment_status: "paid", gateway_payment_id: PAY, payment_utr: null });
      expect(await paid(sql, id)).toEqual([{ amount_paise: 25000, method: "other", note: expect.stringContaining(PAY) }]);
      expect(await balance()).toBe(0);

      // The same message again, another event for the same payment, and the Worker's own check.
      for (const event of ["evt_1", "evt_2", null]) expect((await confirm(sql, event)).result).toBe("duplicate");
      expect(await paid(sql, id)).toHaveLength(1);
      expect((await one(sql, "gateway_for_order($1)", [id])).blocked).toBe("already_paid");
      expect((await one(sql, "gateway_status($1)", [OWNER_A])).webhook_seen_at).toBeTruthy();
    }));

  it("needs the exact amount, a known order and the right shop", () =>
    rolledBack(db, async (sql) => {
      const id = await newOrder(sql);
      await start(sql, id);
      expect((await confirm(sql, "e1", { amount: 100 })).result).toBe("amount_mismatch");
      expect((await confirm(sql, "e2", { id: "order_BBBBBBBBBBBBBB" })).result).toBe("unknown_order");
      expect((await confirm(sql, "e3", { business: SERVICE })).result).toBe("unknown_order");
      expect(await read(sql, id)).toMatchObject({ payment_claim: "unpaid", payment_status: "pending" });
    }));

  it("in test mode never marks the order paid", () =>
    rolledBack(db, async (sql) => {
      const id = await newOrder(sql);
      await start(sql, id, RZP, TEST);
      expect(await confirm(sql, "e1")).toEqual({ result: "test_paid", order_id: id });
      expect(await read(sql, id)).toMatchObject({ payment_claim: "unpaid", payment_status: "pending" });
      expect(await paid(sql, id)).toHaveLength(0);
    }));

  it("one payment id can't pay two orders", () =>
    rolledBack(db, async (sql) => {
      await start(sql, await newOrder(sql));
      const second = await newOrder(sql, "9822222222");
      await start(sql, second, "order_BBBBBBBBBBBBBB");
      await confirm(sql, "e1");
      const again = await sql(WORKER, "select public.gateway_confirm($1, 'e2', 'order_BBBBBBBBBBBBBB', $2, 25000)", [SHOP, PAY]);
      expect(again.error).toMatch(/payment_id/);
      expect((await read(sql, second)).payment_claim).toBe("unpaid");
    }));

  it("is recorded when the customer had also sent a UTR, and when they are not in the list", () =>
    rolledBack(db, async (sql) => {
      const id = await newOrder(sql);
      await start(sql, id);
      await sql(WORKER, "select public.claim_order_payment($1, '412345678901')", [id]);
      expect((await confirm(sql, "e1")).result).toBe("paid");
      expect((await read(sql, id)).payment_claim).toBe("verified");

      const other = await newOrder(sql, "9822222222");
      await sql("postgres", "update public.orders set customer_id = null where id = $1", [other]);
      await start(sql, other, "order_BBBBBBBBBBBBBB");
      await confirm(sql, "e2", { id: "order_BBBBBBBBBBBBBB", pay: "pay_BBBBBBBBBBBBBB" });
      expect(await read(sql, other)).toMatchObject({ payment_claim: "verified", payment_status: "paid" });
    }));

  it("doesn't start for cancelled orders or while a UTR is being checked", () =>
    rolledBack(db, async (sql) => {
      await connect(sql);
      await one(sql, "gateway_activate($1)", [OWNER_A]);
      const id = await newOrder(sql);
      await sql(WORKER, "select public.claim_order_payment($1, '412345678901')", [id]);
      expect((await one(sql, "gateway_for_order($1)", [id])).blocked).toBe("already_claimed");
      await sql(A, "update public.orders set status = 'cancelled' where id = $1", [id]);
      expect((await one(sql, "gateway_for_order($1)", [id])).blocked).toBe("order_cancelled");
    }));
});

describe("shop profile and templates", () => {
  it("an owner edits their own; the shop page shows it", () =>
    rolledBack(db, async (sql) => {
      const logo = `${SHOP}/11111111-1111-4111-8111-111111111111.webp`;
      const saved = await sql(
        A,
        `update public.businesses set logo_path = $1, category = 'Kirana', address = 'MG Road', opens_at = '09:00', closes_at = '21:30',
           weekly_off = 0, message_templates = '{"reorder": "Namaste {customer}"}' where id = $2`,
        [logo, SHOP],
      );
      expect(saved.error).toBeUndefined();
      expect(await shop(sql)).toMatchObject({ logo_path: logo, category: "Kirana", address: "MG Road", opens_at: "09:00", closes_at: "21:30", weekly_off: 0, city: "Pune" });
      expect(await shop(sql)).not.toHaveProperty("message_templates");
      expect((await sql(A, "update public.businesses set category = 'x' where id = $1", [SERVICE])).affected).toBe(0);
    }));

  it.each([
    ["another shop's photo", `logo_path = '${SERVICE}/11111111-1111-4111-8111-111111111111.webp'`],
    ["an outside picture", "cover_path = 'https://evil.example/x.jpg'"],
    ["only one of the two hours", "opens_at = '09:00', closes_at = null"],
    ["templates that are not an object", "message_templates = '[]'"],
    ["very long templates", `message_templates = jsonb_build_object('a', repeat('x', 13000))`],
  ])("refuses %s", (_what, set) =>
    rolledBack(db, async (sql) => {
      expect((await sql(A, `update public.businesses set ${set} where id = $1`, [SHOP])).error).toMatch(/check constraint/);
    }),
  );
});

describe("sitemap", () => {
  it("has only links of open shops that did not opt out", () =>
    rolledBack(db, async (sql) => {
      expect(await one(sql, "sitemap_shops()")).toEqual(["demo-cooling", "demo-kirana"]);
      await sql(A, "update public.businesses set list_in_search = false where id = $1", [SHOP]);
      expect(await one(sql, "sitemap_shops()")).toEqual(["demo-cooling"]);
    }));
});

describe("dashboard", () => {
  const home = async (sql: Sql, who = A, business = SHOP) => (await sql(who, "select public.dashboard_home($1) as h", [business])).rows[0]?.h;

  it("counts today's orders, payments to check, dues, customers and this month's sales", () =>
    rolledBack(db, async (sql) => {
      const before = await home(sql);
      const id = await newOrder(sql);
      await sql(WORKER, "select public.claim_order_payment($1, '412345678901')", [id]);
      await sql("postgres", "insert into public.due_items (business_id, customer_id, kind, title, due_date) values ($1, $2, 'custom', 'x', '2020-01-01')", [SHOP, SHOP_CUSTOMER]);
      const after = await home(sql);
      expect(after).toEqual({
        orders_today: before.orders_today + 1,
        payments_to_check: before.payments_to_check + 1,
        dues_today: before.dues_today + 1,
        customers: before.customers + 1,
        month_sales_paise: before.month_sales_paise + 25000,
      });
      await sql("postgres", "update public.customers set opt_out_reminders = true where id = $1", [SHOP_CUSTOMER]);
      expect((await home(sql)).dues_today).toBeLessThan(after.dues_today); // STOP: not in the list
      await sql(A, "update public.orders set status = 'cancelled' where id = $1", [id]);
      expect((await home(sql)).month_sales_paise).toBe(before.month_sales_paise);
    }));

  it("another owner sees nothing", () =>
    rolledBack(db, async (sql) => {
      await newOrder(sql);
      expect(await home(sql, owner(OWNER_B))).toEqual({ orders_today: 0, payments_to_check: 0, dues_today: 0, customers: 0, month_sales_paise: 0 });
      expect((await sql(ANON, "select public.dashboard_home($1)", [SHOP])).error).toMatch(/permission denied/);
    }));

  it("knows when a product was last bought", () =>
    rolledBack(db, async (sql) => {
      const id = await newOrder(sql);
      const dues = await sql(A, "select id from public.due_items where customer_id = (select customer_id from public.orders where id = $1) and kind = 'reorder'", [id]);
      expect(dues.rows).toHaveLength(1);
      const last = "select last_on = (now() at time zone 'Asia/Kolkata')::date as today from public.due_last_bought($1)";
      const ids = dues.rows.map((r) => r.id);
      expect((await sql(A, last, [ids])).rows).toEqual([{ today: true }]);
      expect((await sql(owner(OWNER_B), last, [ids])).rows).toEqual([]);
    }));
});

it("0009 can be run twice", async () => {
  await db.exec(readFileSync(new URL("../migrations/0009_brand_product.sql", import.meta.url), "utf8"));
});
