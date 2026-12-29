// UPI payment check (claim, verify, reject), the order's email and the email log (0008).
import type { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { ANON, ATTA, OWNER_A, OWNER_B, SHOP, WORKER, owner, placeOrder, rolledBack, startDatabase, type Sql } from "./db";

let db: PGlite;
beforeAll(async () => {
  db = await startDatabase();
});

const A = owner(OWNER_A);
const UTR = "412345678901";
const newOrder = async (sql: Sql, phone = "9811111111") =>
  (await placeOrder(sql, [{ product_id: ATTA, qty: 1 }], { phone })).rows[0].o.order_id as string;
const claim = (sql: Sql, id: string, utr = UTR) => sql(WORKER, "select public.claim_order_payment($1, $2) as r", [id, utr]);
const review = (sql: Sql, id: string, verify: boolean, who = A) =>
  sql(who, "select public.review_order_payment($1, $2)", [id, verify]);
const read = async (sql: Sql, id: string) => (await sql("postgres", "select * from public.orders where id = $1", [id])).rows[0];
const state = async (sql: Sql, id: string) =>
  (await sql(WORKER, "select public.public_order_payment($1) as s", [id])).rows[0].s;

describe("UPI payment check", () => {
  it("goes unpaid -> claimed -> verified, and records the payment once", () =>
    rolledBack(db, async (sql) => {
      const id = await newOrder(sql);
      expect(await state(sql, id)).toBe("unpaid");
      expect((await claim(sql, id)).rows[0].r).toEqual({ payment: "payment_claimed", changed: true });
      expect(await read(sql, id)).toMatchObject({ payment_claim: "payment_claimed", payment_status: "pending" }); // never automatic

      expect((await review(sql, id, true)).error).toBeUndefined();
      const order = await read(sql, id);
      expect(order).toMatchObject({ payment_claim: "verified", payment_status: "paid", payment_verified_by: OWNER_A });
      expect(order.payment_verified_at).toBeTruthy();
      const paid = await sql(A, "select amount_paise, method, note from public.payments where order_id = $1", [id]);
      expect(paid.rows).toEqual([{ amount_paise: 25000, method: "upi", note: expect.stringContaining(UTR) }]);

      expect((await review(sql, id, true)).error).toMatch(/already checked/);
      expect((await review(sql, id, false)).error).toMatch(/already checked/);
      expect((await claim(sql, id, "999999999999")).error).toBe("already_paid");
    }));

  it("lets the customer send a UTR again after a rejection", () =>
    rolledBack(db, async (sql) => {
      const id = await newOrder(sql);
      await claim(sql, id);
      expect((await claim(sql, id, "500000000001")).error).toBe("already_claimed");
      expect((await review(sql, id, false)).error).toBeUndefined();
      expect(await state(sql, id)).toBe("rejected");
      expect((await sql("postgres", "select 1 from public.payments where order_id = $1", [id])).rows).toHaveLength(0);
      expect((await claim(sql, id, "500000000001")).rows[0].r.changed).toBe(true);
    }));

  it("records only what is still due after a part payment", () =>
    rolledBack(db, async (sql) => {
      const id = await newOrder(sql);
      await sql(
        A,
        `insert into public.payments (business_id, customer_id, order_id, amount_paise, method)
         select business_id, customer_id, id, 10000, 'cash' from public.orders where id = $1`,
        [id],
      );
      await claim(sql, id);
      await review(sql, id, true);
      const sum = await sql("postgres", "select sum(amount_paise)::int as n from public.payments where order_id = $1", [id]);
      expect(sum.rows[0].n).toBe(25000);
    }));

  it("marks the order paid when the customer isn't in the list", () =>
    rolledBack(db, async (sql) => {
      const id = await newOrder(sql);
      await sql("postgres", "update public.orders set customer_id = null where id = $1", [id]);
      await claim(sql, id);
      expect((await review(sql, id, true)).error).toBeUndefined();
      expect(await read(sql, id)).toMatchObject({ payment_claim: "verified", payment_status: "paid" });
    }));

  it("refuses a UTR already used for another order, however it is written", () =>
    rolledBack(db, async (sql) => {
      const first = await newOrder(sql);
      const second = await newOrder(sql, "9822222222");
      await claim(sql, first);
      for (const same of [UTR, "4123 4567 8901", `utr ${UTR}`]) expect((await claim(sql, second, same)).error).toBe("utr_used");
      expect((await claim(sql, first, `UTR${UTR}`)).rows[0].r.changed).toBe(false); // the same order again: fine
      await review(sql, first, false);
      expect((await claim(sql, second)).error).toBeUndefined(); // free again once rejected
    }));

  it("refuses bad UTRs, cancelled, paid and unknown orders", () =>
    rolledBack(db, async (sql) => {
      const id = await newOrder(sql);
      expect((await claim(sql, id, "12345")).error).toMatch(/orders_payment_utr_check/);
      await sql(A, "update public.orders set payment_status = 'paid' where id = $1", [id]);
      expect((await claim(sql, id)).error).toBe("already_paid");
      expect(await state(sql, id)).toBe("paid");
      await sql(A, "update public.orders set payment_status = 'pending', status = 'cancelled' where id = $1", [id]);
      expect((await claim(sql, id)).error).toBe("order_cancelled");
      expect((await claim(sql, "00000000-0000-4000-8000-000000000000")).error).toBe("order_not_found");
    }));

  it("only the shop's own owner can verify, and only through the function", () =>
    rolledBack(db, async (sql) => {
      const id = await newOrder(sql);
      await claim(sql, id);
      expect((await review(sql, id, true, owner(OWNER_B))).error).toBe("Order not found.");
      expect((await review(sql, id, true, ANON as typeof A)).error).toMatch(/permission denied/);
      const direct = await sql(A, "update public.orders set payment_claim = 'verified' where id = $1", [id]);
      expect(direct.error).toMatch(/permission denied/);
      for (const who of [ANON, A]) {
        expect((await sql(who, "select public.claim_order_payment($1, $2)", [id, UTR])).error).toMatch(/permission denied/);
        expect((await sql(who, "select public.order_for_email($1)", [id])).error).toMatch(/permission denied/);
      }
    }));
});

describe("customer email on an order", () => {
  const withEmail = (sql: Sql, email: string | null, requestId: string) =>
    sql(WORKER, "select public.create_public_order('demo-kirana', $1::uuid, $2::jsonb, 'Buyer', '9811111111', '', $3) as o", [
      requestId,
      JSON.stringify([{ product_id: ATTA, qty: 1 }]),
      email,
    ]);
  const REQUEST = "0b6f4d1e-0000-4000-8000-000000000009";

  it("is saved with the order, never in the public answers", () =>
    rolledBack(db, async (sql) => {
      const { o } = (await withEmail(sql, "buyer@example.com", REQUEST)).rows[0];
      expect((await read(sql, o.order_id)).customer_email).toBe("buyer@example.com");
      expect(JSON.stringify(o)).not.toContain("buyer@example.com");
      const shop = await sql(ANON, "select public.public_shop('demo-kirana') as s");
      expect(JSON.stringify(shop.rows)).not.toMatch(/email/);
      const mail = (await sql(WORKER, "select public.order_for_email($1, $2) as m", [o.order_id, OWNER_A])).rows[0].m;
      expect(mail).toMatchObject({ customer_email: "buyer@example.com", owner_email: "demo-owner-a@example.com" });
      expect((await sql(WORKER, "select public.order_for_email($1, $2) as m", [o.order_id, OWNER_B])).rows[0].m).toBeNull();
    }));

  it("is optional", () =>
    rolledBack(db, async (sql) => {
      const r = await withEmail(sql, null, REQUEST);
      expect(r.error).toBeUndefined();
      expect((await read(sql, r.rows[0].o.order_id)).customer_email).toBeNull();
    }));
});

describe("notification_log", () => {
  const begin = async (sql: Sql, id: string, kind = "order_placed_owner", mine = 200, all = 290) =>
    (await sql(WORKER, "select public.begin_notification($1, $2, 'r***@example.com', $3, $4) as r", [id, kind, mine, all])).rows[0]?.r;

  it("sends each email once per order", () =>
    rolledBack(db, async (sql) => {
      const id = await newOrder(sql);
      const first = await begin(sql, id);
      expect(first.id).toBeTruthy();
      expect(await begin(sql, id)).toEqual({ skip: "duplicate" });
      await sql(WORKER, "select public.finish_notification($1, true)", [first.id]);
      expect((await sql(A, "select kind, status from public.notification_log")).rows).toEqual([{ kind: "order_placed_owner", status: "sent" }]);
      expect((await begin(sql, id, "payment_claimed")).id).toBeTruthy();
      expect((await begin(sql, id, "payment_claimed")).id).toBeTruthy(); // claimed again after a rejection
    }));

  it("stops at the daily limits: per business and in total", () =>
    rolledBack(db, async (sql) => {
      const id = await newOrder(sql);
      expect((await begin(sql, id, "order_placed_owner", 1)).id).toBeTruthy();
      expect(await begin(sql, id, "order_placed_customer", 1)).toEqual({ skip: "limit" });
      expect(await begin(sql, id, "order_confirmed", 200, 1)).toEqual({ skip: "limit" });
      await sql("postgres", "update public.notification_log set created_at = now() - interval '2 days'");
      expect((await begin(sql, id, "order_delivered", 1)).id).toBeTruthy();
    }));

  it("an owner reads only their own rows; nobody but the Worker writes", () =>
    rolledBack(db, async (sql) => {
      await begin(sql, await newOrder(sql));
      expect((await sql(A, "select * from public.notification_log")).rows).toHaveLength(1);
      expect((await sql(owner(OWNER_B), "select * from public.notification_log")).rows).toHaveLength(0);
      expect((await sql(ANON, "select * from public.notification_log")).error).toMatch(/permission denied/);
      for (const text of [
        `insert into public.notification_log (business_id, order_id, kind, recipient_masked) select '${SHOP}', id, 'payment_claimed', 'x***@y' from public.orders limit 1`,
        "update public.notification_log set status = 'sent'",
        "delete from public.notification_log",
      ]) {
        expect((await sql(A, text)).error).toMatch(/permission denied/);
      }
    }));
});

it("0008 can be run twice", async () => {
  await db.exec(readFileSync(new URL("../migrations/0008_email_notifications.sql", import.meta.url), "utf8"));
});
