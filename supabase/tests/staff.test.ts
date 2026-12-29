// Staff roles (0010): what a manager and a staff member can and can't do, tried directly against
// the database, as someone would who skips the app. Also inviting, joining, limits and the log.
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { ANON, ATTA, MILK, NEW_USER, OWNER_A, OWNER_B, SERVICE, SHOP, SHOP_CUSTOMER, WORKER, owner, placeOrder, rolledBack, startDatabase, type Sql } from "./db";

let db: PGlite;
beforeAll(async () => {
  db = await startDatabase();
});

const A = owner(OWNER_A);
const B = owner(OWNER_B);
const P = owner(NEW_USER); // the person who joins
const OTHER = "44444444-4444-4444-8444-444444444444";
const ORDER = "a2000000-0000-4000-8000-000000000001";

const plan = (sql: Sql, name: string, expires: string | null = null) =>
  sql("postgres", "update public.businesses set plan = $2, plan_expires_at = $3 where id = $1", [SHOP, name, expires]);
const addUser = (sql: Sql, id = NEW_USER, email = "helper@example.com") =>
  sql("postgres", "insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())", [id, email]);
const invite = (sql: Sql, email = "helper@example.com", role = "staff", who = OWNER_A, shop = SHOP) =>
  sql(WORKER, "select public.create_staff_invite($1, $2, $3, $4) as i", [who, shop, email, role]);
const accept = (sql: Sql, token: string, who = P) => sql(who, "select public.accept_staff_invite($1) as id", [token]);

// NEW_USER works in the shop with this role.
async function join(sql: Sql, role: "manager" | "staff") {
  await plan(sql, "lite");
  await addUser(sql);
  const { i } = (await invite(sql, "helper@example.com", role)).rows[0];
  const done = await accept(sql, i.token);
  expect(done.error).toBeUndefined();
}

describe("a staff member", () => {
  it("sees orders and products of the shop, and nothing else", () =>
    rolledBack(db, async (sql) => {
      await join(sql, "staff");
      expect((await sql(P, "select id from public.businesses")).rows).toEqual([{ id: SHOP }]);
      expect((await sql(P, "select distinct business_id from public.orders")).rows).toEqual([{ business_id: SHOP }]);
      expect((await sql(P, "select distinct business_id from public.products")).rows).toEqual([{ business_id: SHOP }]);
      for (const t of ["customers", "payments", "due_items", "jobs", "assets", "plan_payments", "customer_summary", "notification_log", "staff_invites"]) {
        expect((await sql(P, `select count(*)::int as n from public.${t}`)).rows[0]?.n, t).toBe(0);
      }
      expect((await sql(P, "select * from public.audit_log")).error).toMatch(/permission denied/);
    }));

  it("confirms and delivers orders, but can't cancel them or touch payments", () =>
    rolledBack(db, async (sql) => {
      await join(sql, "staff");
      const placed = await placeOrder(sql, [{ product_id: ATTA, qty: 1 }]);
      const id = placed.rows[0].o.order_id;
      const set = (what: string) => sql(P, `update public.orders set ${what} where id = $1`, [id]);
      expect(await set("status = 'confirmed'")).toMatchObject({ affected: 1, error: undefined });
      expect(await set("status = 'delivered'")).toMatchObject({ affected: 1, error: undefined });
      expect((await set("status = 'cancelled'")).error).toMatch(/cancel sirf owner ya manager/);
      expect((await set("payment_status = 'paid'")).error).toMatch(/Payment sirf owner ya manager/);
      await sql(WORKER, "select public.claim_order_payment($1, '412345678901')", [id]);
      expect((await sql(P, "select public.review_order_payment($1, true)", [id])).error).toBe("Order not found.");
      expect((await sql(P, "insert into public.payments (business_id, customer_id, amount_paise, method) values ($1, $2, 100, 'cash')", [SHOP, SHOP_CUSTOMER])).error).toMatch(/row-level security/);
    }));

  it("changes stock; the price only when the owner allows it; nothing else on a product", () =>
    rolledBack(db, async (sql) => {
      await join(sql, "staff");
      const set = (what: string) => sql(P, `update public.products set ${what} where id = $1`, [ATTA]);
      expect(await set("is_available = false, few_left = true")).toMatchObject({ affected: 1, error: undefined });
      expect((await set("price_paise = 1")).error).toMatch(/sirf stock/);
      expect((await set("mrp_paise = 99900")).error).toMatch(/sirf stock/);
      expect((await sql(P, "update public.businesses set staff_can_edit_price = true")).affected).toBe(0);
      expect((await sql(A, "update public.businesses set staff_can_edit_price = true where id = $1", [SHOP])).affected).toBe(1);
      expect(await set("price_paise = 24000")).toMatchObject({ affected: 1, error: undefined });
      expect((await set("name = 'x'")).error).toMatch(/sirf stock/);
      expect((await set(`business_id = '${SERVICE}'`)).error).toBeDefined();
      expect((await sql(P, "delete from public.products where id = $1", [ATTA])).affected).toBe(0);
      expect((await sql(P, "insert into public.products (business_id, name, price_paise) values ($1, 'x', 1)", [SHOP])).error).toMatch(/row-level security/);
    }));

  it("gets no visits, reports or lists", () =>
    rolledBack(db, async (sql) => {
      await join(sql, "staff");
      expect((await sql(P, "select public.shop_activity($1)", [SHOP])).error).toBe("Not allowed");
      expect((await sql(P, "select * from public.old_udhaar($1)", [SHOP])).rows).toEqual([]);
      expect((await sql(P, "select * from public.lapsed_customers($1)", [SHOP])).rows).toEqual([]);
      expect((await sql(P, "select * from public.business_activity($1)", [SHOP])).rows).toEqual([]);
    }));
});

describe("a manager", () => {
  it("runs the daily business: products, prices, customers, reminders, payments", () =>
    rolledBack(db, async (sql) => {
      await join(sql, "manager");
      for (const [statement, params] of [
        ["update public.products set price_paise = 26000, name = 'Atta 5kg' where id = $1", [ATTA]],
        ["insert into public.products (business_id, name, price_paise) values ($1, 'Dal', 9000)", [SHOP]],
        ["insert into public.customers (business_id, name, phone) values ($1, 'Naya', '9000000777')", [SHOP]],
        ["update public.customers set notes = 'x' where id = $1", [SHOP_CUSTOMER]],
        ["insert into public.due_items (business_id, customer_id, kind, title, due_date) values ($1, $2, 'custom', 'x', current_date)", [SHOP, SHOP_CUSTOMER]],
        ["insert into public.payments (business_id, customer_id, order_id, amount_paise, method) values ($1, $2, $3, 37800, 'cash')", [SHOP, SHOP_CUSTOMER, ORDER]],
        ["update public.orders set status = 'cancelled' where id = $1", [ORDER]],
      ] as const) {
        expect(await sql(P, statement, params), statement).toMatchObject({ affected: 1, error: undefined });
      }
      expect((await sql("postgres", "select payment_status as s from public.orders where id = $1", [ORDER])).rows[0].s).toBe("paid");
    }));

  it("can verify a UPI payment", () =>
    rolledBack(db, async (sql) => {
      await join(sql, "manager");
      const id = (await placeOrder(sql, [{ product_id: MILK, qty: 1 }])).rows[0].o.order_id;
      await sql(WORKER, "select public.claim_order_payment($1, '412345678901')", [id]);
      expect((await sql(P, "select public.review_order_payment($1, true)", [id])).error).toBeUndefined();
    }));

  // The owner's money and shop: nothing here may work for a manager or staff.
  it.each(["manager", "staff"] as const)("%s can't touch what is the owner's only", (role) =>
    rolledBack(db, async (sql) => {
      await join(sql, role);
      for (const change of ["upi_id = 'thief@upi'", "slug = 'new-link'", "name = 'x'", "is_open = false", "staff_can_edit_price = true", "whatsapp_number = '9999999999'"]) {
        expect((await sql(P, `update public.businesses set ${change} where id = $1`, [SHOP])).affected, change).toBe(0);
      }
      expect((await sql(P, "update public.businesses set plan = 'pro'")).error).toMatch(/permission denied/);
      expect((await sql(P, "delete from public.businesses")).error).toMatch(/permission denied/);
      expect((await sql(P, "insert into public.plan_payments (business_id, plan, amount_paise, reference) values ($1, 'pro', 1, '412345678901')", [SHOP])).error).toMatch(/row-level security/);
      expect((await sql(P, "select * from public.payment_gateways")).error).toMatch(/permission denied/);
      // The Worker's payment functions go by the logged-in user: this one owns no shop.
      expect((await sql(WORKER, "select public.gateway_connect($1, 'rzp_test_abcdefgh', 'v1.a.b', 'v1.a.b')", [NEW_USER])).error).toBe("no_business");
      expect((await sql(P, "update public.business_members set role = 'manager'")).affected).toBe(0);
      expect((await sql(P, "insert into public.business_members (business_id, user_id, role, email) values ($1, $2, 'manager', 'x@example.com')", [SHOP, OWNER_B])).error).toMatch(/permission denied/);
      expect((await invite(sql, "friend@example.com", "manager", NEW_USER)).error).toBe("not_owner");
      expect((await sql(P, "insert into storage.objects (bucket_id, name) values ('plan-payment-proofs', $1)", [`${SHOP}/${crypto.randomUUID()}.webp`])).error).toMatch(/row-level security/);
    }),
  );

  it("adds product photos, but can't delete the shop's logo; staff can do neither", () =>
    rolledBack(db, async (sql) => {
      const logo = `${SHOP}/${crypto.randomUUID()}.webp`;
      await sql("postgres", "insert into storage.objects (bucket_id, name) values ('product-images', $1), ('product-images', $2)", [logo, logo.replace(".webp", "-thumb.webp")]);
      await sql("postgres", "update public.businesses set logo_path = $2 where id = $1", [SHOP, logo]);
      await join(sql, "manager");
      const upload = () => sql(P, "insert into storage.objects (bucket_id, name) values ('product-images', $1)", [`${SHOP}/${crypto.randomUUID()}.webp`]);
      expect((await upload()).error).toBeUndefined();
      expect((await sql(P, "delete from storage.objects where bucket_id = 'product-images'")).affected).toBe(1); // only the new one
      await sql(A, "update public.business_members set role = 'staff'");
      expect((await upload()).error).toMatch(/row-level security/);
      expect((await sql(A, "delete from storage.objects where bucket_id = 'product-images'")).affected).toBe(2);
    }));

  it("sees nothing of another shop", () =>
    rolledBack(db, async (sql) => {
      await join(sql, "manager");
      for (const t of ["customers", "products", "orders", "assets", "jobs", "due_items", "payments"]) {
        expect((await sql(P, `select count(*)::int as n from public.${t} where business_id <> $1`, [SHOP])).rows[0].n, t).toBe(0);
      }
      expect((await sql(P, "insert into public.customers (business_id, name, phone) values ($1, 'x', '9000000009')", [SERVICE])).error).toMatch(/row-level security/);
      expect((await sql(P, "select public.shop_activity($1)", [SERVICE])).error).toBe("Not allowed");
    }));
});

describe("one person in several shops", () => {
  it("has a different role in each", () =>
    rolledBack(db, async (sql) => {
      // B owns a shop of their own and helps in A's.
      await plan(sql, "lite");
      await sql("postgres", "update auth.users set email_confirmed_at = now()");
      const { i } = (await invite(sql, "demo-owner-b@example.com", "staff")).rows[0];
      expect((await accept(sql, i.token, B)).rows[0].id).toBe(SHOP);
      expect((await sql(B, "select business_id, role, active from public.my_businesses()")).rows).toEqual([
        { business_id: SERVICE, role: "owner", active: true },
        { business_id: SHOP, role: "staff", active: true },
      ]);
      expect((await sql(B, "update public.businesses set city = 'X'")).affected).toBe(1); // only their own
      expect((await sql(B, "select distinct business_id from public.customers")).rows).toEqual([{ business_id: SERVICE }]);
    }));
});

describe("inviting and joining", () => {
  it("needs the link and the invited, confirmed email; the link works once", () =>
    rolledBack(db, async (sql) => {
      await plan(sql, "lite");
      await sql("postgres", "insert into auth.users (id, email) values ($1, 'helper@example.com')", [NEW_USER]);
      await addUser(sql, OTHER, "other@example.com");
      const { i } = (await invite(sql, "Helper@Example.com ")).rows[0];
      const info = (await sql(ANON, "select public.staff_invite_info($1) as v", [i.token])).rows[0].v;
      expect(info).toEqual({ business_name: "Demo Kirana Store", role: "staff", expired: false, email_hint: "h***@example.com" });
      expect((await sql(ANON, "select public.staff_invite_info('nope') as v")).rows[0].v).toBeNull();
      expect((await accept(sql, i.token, owner(OTHER))).error).toMatch(/kisi aur email/);
      expect((await accept(sql, i.token)).error).toMatch(/kisi aur email/); // email not confirmed
      await sql("postgres", "update auth.users set email_confirmed_at = now() where id = $1", [NEW_USER]);
      expect((await accept(sql, i.token)).error).toBeUndefined();
      expect((await accept(sql, i.token)).error).toMatch(/ab kaam nahi karta/);
    }));

  it("refuses an expired link, and a new invite replaces the old link", () =>
    rolledBack(db, async (sql) => {
      await plan(sql, "lite");
      await addUser(sql);
      const first = (await invite(sql)).rows[0].i.token;
      const second = (await invite(sql, "helper@example.com", "manager")).rows[0].i.token;
      expect((await accept(sql, first)).error).toMatch(/ab kaam nahi karta/);
      await sql("postgres", "update public.staff_invites set expires_at = now() - interval '1 minute'");
      expect((await accept(sql, second)).error).toMatch(/ab kaam nahi karta/);
    }));

  it("never shows a token hash, and only the owner sees the invites", () =>
    rolledBack(db, async (sql) => {
      await plan(sql, "lite");
      await invite(sql);
      expect((await sql(A, "select token_hash from public.staff_invites")).error).toMatch(/permission denied/);
      expect((await sql(A, "select email, role from public.staff_invites")).rows).toEqual([{ email: "helper@example.com", role: "staff" }]);
      expect((await sql(B, "select email from public.staff_invites")).rows).toEqual([]);
      expect((await sql(B, "delete from public.staff_invites")).affected).toBe(0);
      expect((await sql(A, "select public.create_staff_invite($1, $2, 'x@example.com', 'staff')", [OWNER_A, SHOP])).error).toMatch(/permission denied/);
      expect((await invite(sql, "x@example.com", "staff", OWNER_B)).error).toBe("not_owner");
      expect((await invite(sql, "demo-owner-a@example.com")).error).toBe("own_email");
    }));

  it("keeps to the plan: free 0, lite 2, pro 5", () =>
    rolledBack(db, async (sql) => {
      const howMany = async () => {
        let n = 0;
        while (n < 9 && !(await invite(sql, `s${n}@example.com`)).error) n++;
        await sql("postgres", "delete from public.staff_invites; ");
        return n;
      };
      await plan(sql, "free");
      expect(await howMany()).toBe(0);
      await plan(sql, "lite");
      expect(await howMany()).toBe(2);
      await plan(sql, "pro");
      expect(await howMany()).toBe(5);
      await plan(sql, "pro", "2020-01-01");
      expect(await howMany()).toBe(0);
    }));

  it("checks the limit again when someone joins", () =>
    rolledBack(db, async (sql) => {
      await plan(sql, "lite");
      await addUser(sql);
      const { i } = (await invite(sql)).rows[0];
      await plan(sql, "free");
      expect((await accept(sql, i.token)).error).toMatch(/jagah nahi hai/);
    }));

  it("limits invites per day", () =>
    rolledBack(db, async (sql) => {
      await plan(sql, "lite");
      for (let n = 0; n < 10; n++) expect((await invite(sql)).error).toBeUndefined();
      expect((await invite(sql)).error).toBe("too_many_invites");
    }));
});

describe("access ends at once", () => {
  const sees = async (sql: Sql) => (await sql(P, "select count(*)::int as n from public.orders")).rows[0].n;

  it("when the owner removes the person", () =>
    rolledBack(db, async (sql) => {
      await join(sql, "manager");
      expect(await sees(sql)).toBeGreaterThan(0);
      expect((await sql(B, "delete from public.business_members")).affected).toBe(0); // another owner can't
      expect((await sql(A, "delete from public.business_members where user_id = $1", [NEW_USER])).affected).toBe(1);
      expect(await sees(sql)).toBe(0);
      expect((await sql(P, "select id from public.businesses")).rows).toEqual([]);
      expect((await sql(WORKER, "select public.order_for_email($1, $2) as o", [ORDER, NEW_USER])).rows[0].o).toBeNull();
    }));

  it("while the plan has no room, and comes back with the plan", () =>
    rolledBack(db, async (sql) => {
      await join(sql, "manager");
      await plan(sql, "lite", "2020-01-01");
      expect(await sees(sql)).toBe(0);
      expect((await sql(P, "select active from public.my_businesses()")).rows).toEqual([{ active: false }]);
      await plan(sql, "lite");
      expect(await sees(sql)).toBeGreaterThan(0);
    }));

  it("when the person leaves", () =>
    rolledBack(db, async (sql) => {
      await join(sql, "staff");
      expect((await sql(P, "delete from public.business_members where business_id = $1", [SHOP])).affected).toBe(1);
      expect(await sees(sql)).toBe(0);
    }));
});

describe("the log", () => {
  it("shows the owner who changed a price, stock and an order", () =>
    rolledBack(db, async (sql) => {
      await join(sql, "manager");
      await sql(P, "update public.products set price_paise = 26000 where id = $1", [ATTA]);
      await sql(P, "update public.products set is_available = false where id = $1", [ATTA]);
      await sql(A, "update public.orders set status = 'confirmed' where id = $1", [ORDER]);
      await sql(P, "insert into public.customers (business_id, name, phone) values ($1, 'P', '9000000771'), ($1, 'Q', '9000000772')", [SHOP]);
      const log = (await sql(A, "select who, action, details from public.business_activity($1)", [SHOP])).rows;
      const find = (action: string) => log.find((r) => r.action === action);
      expect(find("price_changed")).toMatchObject({ who: "helper@example.com", details: { name: "Atta 5 kg", old: 25000, new: 26000 } });
      expect(find("stock_changed")).toMatchObject({ who: "helper@example.com", details: { new: false } });
      expect(find("order_status")).toMatchObject({ who: "owner", details: { code: "A20000", old: "delivered", new: "confirmed" } });
      expect(find("customer_added")).toMatchObject({ details: { count: 2 } });
      expect(find("staff_joined")).toMatchObject({ details: { name: "helper@example.com", new: "manager" } });
      expect((await sql(B, "select * from public.business_activity($1)", [SHOP])).rows).toEqual([]);
      expect((await sql(P, "delete from public.audit_log")).error).toMatch(/permission denied/);
    }));

  it("logs the link and the UPI ID for every shop, and daily work only for shops with staff", () =>
    rolledBack(db, async (sql) => {
      await sql(A, "update public.products set price_paise = 26000 where id = $1", [ATTA]);
      await sql(A, "update public.businesses set upi_id = 'new@upi', slug = 'nayi-dukaan' where id = $1", [SHOP]);
      const log = (await sql(A, "select action from public.business_activity($1)", [SHOP])).rows.map((r) => r.action);
      expect(log.sort()).toEqual(["link_changed", "upi_changed"]);
    }));

  it("a customer's order still works in a shop with staff, and isn't logged", () =>
    rolledBack(db, async (sql) => {
      await join(sql, "staff");
      const before = (await sql("postgres", "select count(*)::int as n from public.audit_log")).rows[0].n;
      expect((await placeOrder(sql, [{ product_id: ATTA, qty: 1 }])).error).toBeUndefined();
      expect((await sql("postgres", "select count(*)::int as n from public.audit_log")).rows[0].n).toBe(before);
    }));
});
