// Input rules the database enforces itself, whatever the app or an API client sends:
// links (slugs), Indian mobile numbers and UPI reference numbers (UTR).
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { ANON, ATTA, OWNER_A, OWNER_B, SERVICE, SHOP, owner, placeOrder, rolledBack, startDatabase } from "./db";

let db: PGlite;
beforeAll(async () => {
  db = await startDatabase();
});

const setSlug = (who: string, slug: string) =>
  [owner(who), "update public.businesses set slug = $1 where owner_id = $2", [slug, who]] as const;

describe("slug validation", () => {
  it.each(["sharma-kirana", "abc", "shop-24x7", "a".repeat(50)])("accepts %s", (slug) =>
    rolledBack(db, async (sql) => {
      expect(await sql(...setSlug(OWNER_A, slug))).toMatchObject({ affected: 1, error: undefined });
    }),
  );

  it.each([
    "ab",
    "a".repeat(51),
    "Sharma",
    "sharma kirana",
    "sharma--kirana",
    "-sharma",
    "sharma-",
    "sharma_kirana",
    "admin",
    "login",
    "paytm",
    "upi",
    "customer-care",
    "refund",
  ])("refuses %s", (slug) =>
    rolledBack(db, async (sql) => {
      expect((await sql(...setSlug(OWNER_A, slug))).error).toMatch(/businesses_slug_check/);
    }),
  );

  it("refuses a link another business has", () =>
    rolledBack(db, async (sql) => {
      expect((await sql(...setSlug(OWNER_A, "demo-cooling"))).error).toMatch(/businesses_slug_key/);
    }));

  it("allows one change only", () =>
    rolledBack(db, async (sql) => {
      expect((await sql(...setSlug(OWNER_A, "demo-kirana-pune"))).error).toBeUndefined();
      expect((await sql(...setSlug(OWNER_A, "demo-kirana-pune-2"))).error).toBe(
        "Your link was already changed once. Contact support to change it again.",
      );
    }));

  it("keeps an old link reserved, so nobody else can take over its posters and QR codes", () =>
    rolledBack(db, async (sql) => {
      await sql(...setSlug(OWNER_A, "demo-kirana-pune"));
      const takeOver = await sql(...setSlug(OWNER_B, "demo-kirana"));
      expect(takeOver.error).toBe("This link is already taken.");
      const free = await sql(owner(OWNER_B), "select public.slug_available('demo-kirana') as ok");
      expect(free.rows[0].ok).toBe(false);
      // A refused change reserves nothing.
      expect((await sql(...setSlug(OWNER_A, "demo-kirana-pune-2"))).error).toMatch(/already changed once/);
      const reserved = await sql("postgres", "select slug, business_id from public.retired_slugs");
      expect(reserved.rows).toEqual([{ slug: "demo-kirana", business_id: SHOP }]);
    }));

  it("says whether a link is free, for logged-in users only", () =>
    rolledBack(db, async (sql) => {
      const check = (slug: string) => sql(owner(OWNER_B), "select public.slug_available($1) as ok", [slug]);
      expect((await check("new-shop-name")).rows[0].ok).toBe(true);
      expect((await check("demo-kirana")).rows[0].ok).toBe(false);
      const anon = await sql(ANON, "select public.slug_available('new-shop-name')");
      expect(anon.error).toMatch(/permission denied for function slug_available/);
    }));
});

describe("phone validation", () => {
  const addCustomer = (phone: string) =>
    [owner(OWNER_A), "insert into public.customers (business_id, name, phone) values ($1, 'Test', $2)", [SHOP, phone]] as const;

  it.each(["9876543210", "8000000000", "7000000000", "6000000000"])("accepts %s", (phone) =>
    rolledBack(db, async (sql) => {
      expect(await sql(...addCustomer(phone))).toMatchObject({ affected: 1, error: undefined });
    }),
  );

  it.each(["5876543210", "0987654321", "987654321", "98765432101", "+919876543210", "98765 43210", "98765abc10", ""])(
    "refuses %s",
    (phone) =>
      rolledBack(db, async (sql) => {
        expect((await sql(...addCustomer(phone))).error).toMatch(/customers_phone_check/);
      }),
  );

  it("checks the business's WhatsApp number and public orders too", () =>
    rolledBack(db, async (sql) => {
      const biz = await sql(owner(OWNER_B), "update public.businesses set whatsapp_number = '5000000000' where id = $1", [SERVICE]);
      expect(biz.error).toMatch(/businesses_whatsapp_number_check/);
      const order = await placeOrder(sql, [{ product_id: ATTA, qty: 1 }], { phone: "12345" });
      expect(order.error).toMatch(/phone_check/);
      const count = await sql("postgres", "select count(*)::int as n from public.orders where customer_phone = '12345'");
      expect(count.rows[0].n).toBe(0);
    }));
});

describe("UTR (UPI reference number) for plan payments", () => {
  const send = (reference: string | null) =>
    [
      owner(OWNER_A),
      "insert into public.plan_payments (business_id, plan, amount_paise, method, reference) values ($1, 'lite', 19900, 'upi', $2)",
      [SHOP, reference],
    ] as const;

  it("accepts the 12 digits from the UPI app", () =>
    rolledBack(db, async (sql) => {
      expect(await sql(...send("412345678901"))).toMatchObject({ affected: 1, error: undefined });
    }));

  it.each([null, "", "UTR412345678901", "412345678901 ", "4123 4567 8901", "4123-4567-8901", "41234567890", "4123456789012"])(
    "refuses %s, so one payment can't be sent twice written another way",
    (reference) =>
      rolledBack(db, async (sql) => {
        expect((await sql(...send(reference))).error).toMatch(/plan_payments_reference_format/);
      }),
  );

  it("refuses a UTR that was already sent", () =>
    rolledBack(db, async (sql) => {
      expect((await sql(...send("100000000001"))).error).toMatch(/plan_payments_reference_key/); // the seed's payment
    }));
});
