// Row Level Security and grants, tried the way an attacker would: another owner's
// data, anon access, an owner raising their own plan, and Storage abuse.
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import {
  ANON,
  NEW_USER,
  OWNER_A,
  OWNER_B,
  SERVICE,
  SERVICE_CUSTOMER,
  SHOP,
  owner,
  rolledBack,
  startDatabase,
  type Sql,
} from "./db";

let db: PGlite;
beforeAll(async () => {
  db = await startDatabase();
});

const A = owner(OWNER_A);
const TENANT_TABLES = ["customers", "products", "orders", "assets", "jobs", "due_items", "payments", "plan_payments"];
const denied = /^permission denied/;

describe("one business can't reach another's data", () => {
  it.each(TENANT_TABLES)("owner A sees none of B's %s", (table) =>
    rolledBack(db, async (sql) => {
      // B has rows in every table (the seed has no product or order for B).
      await sql("postgres", "insert into public.products (business_id, name, price_paise) values ($1, 'Filter', 100)", [SERVICE]);
      await sql(
        "postgres",
        "insert into public.orders (business_id, customer_name, customer_phone, items, total_paise) values ($1, 'x', '9000000009', '[]', 0)",
        [SERVICE],
      );
      const all = await sql("postgres", `select count(*)::int as n from public.${table} where business_id = $1`, [SERVICE]);
      const seen = await sql(A, `select count(*)::int as n from public.${table} where business_id = $1`, [SERVICE]);
      expect(all.rows[0].n).toBeGreaterThan(0);
      expect(seen.rows[0].n).toBe(0);
    }),
  );

  it("owner A can't add, change or delete B's rows", () =>
    rolledBack(db, async (sql) => {
      const add = await sql(A, "insert into public.customers (business_id, name, phone) values ($1, 'x', '9000000009')", [SERVICE]);
      expect(add.error).toMatch(/row-level security/);
      expect(await sql(A, "update public.customers set name = 'x' where business_id = $1", [SERVICE])).toMatchObject({ affected: 0 });
      expect(await sql(A, "delete from public.jobs where business_id = $1", [SERVICE])).toMatchObject({ affected: 0 });
      expect(await sql(A, "update public.businesses set name = 'x' where id = $1", [SERVICE])).toMatchObject({ affected: 0 });
    }));

  it("owner A can't point a row at B's customer", () =>
    rolledBack(db, async (sql) => {
      const r = await sql(A, "insert into public.jobs (business_id, customer_id, title) values ($1, $2, 'x')", [SHOP, SERVICE_CUSTOMER]);
      expect(r.error).toMatch(/foreign key/);
    }));
});

describe("anon (not logged in)", () => {
  it.each([...TENANT_TABLES, "businesses", "profiles", "audit_log", "retired_slugs", "customer_summary", "business_members", "staff_invites", "shop_visits", "shop_daily", "product_daily"])("can't read %s", (table) =>
    rolledBack(db, async (sql) => {
      expect((await sql(ANON, `select * from public.${table}`)).error).toMatch(denied);
    }),
  );

  it("can't list businesses, only open one shop by its exact link", () =>
    rolledBack(db, async (sql) => {
      expect((await sql(ANON, "select * from public.public_businesses")).error).toMatch(/does not exist/);
      const shop = (await sql(ANON, "select public.public_shop('demo-kirana') as s")).rows[0].s;
      expect(Object.keys(shop).sort()).toEqual([
        "about", "address", "category", "city", "closes_at", "cover_path", "domain", "facebook_url", "id", "instagram_url", "is_open", "lat",
        "list_in_search", "lng", "logo_path", "maps_url", "name", "online_payment", "opens_at", "owner_name", "owner_photo_path",
        "pincode", "products", "slug", "tagline", "theme", "type", "upi_id", "weekly_off", "whatsapp_number", "white_label", "x_url", "youtube_url",
      ]);
      expect(shop.products.map((p: { name: string }) => p.name)).toEqual(["Atta 5 kg", "Milk 1 litre", "Water jar 20 L"]);
      expect((await sql(ANON, "select public.public_shop('demo') as s")).rows[0].s).toBeNull();
    }));

  it("sees no products of a closed shop", () =>
    rolledBack(db, async (sql) => {
      await sql(A, "update public.businesses set is_open = false where id = $1", [SHOP]);
      expect((await sql(ANON, "select public.public_shop('demo-kirana') as s")).rows[0].s.products).toEqual([]);
    }));

  it("can't call the owner, admin or Worker functions", () =>
    rolledBack(db, async (sql) => {
      for (const call of [
        "public.current_business_ids()",
        "public.is_admin()",
        `public.admin_set_business_plan('${SHOP}', 'pro', null)`,
        "public.admin_list_businesses('')",
        `public.payment_totals('${SHOP}')`,
        "public.slug_available('abc')",
        "public.slug_check('abc')",
        "public.member_business_ids('staff')",
        "public.my_businesses()",
        `public.business_activity('${SHOP}')`,
        "public.accept_staff_invite('x')",
        `public.create_staff_invite('${OWNER_A}', '${SHOP}', 'a@example.com', 'staff')`,
        `public.admin_allow_link_change('${SHOP}')`,
        `public.record_visit('${SHOP}', gen_random_uuid())`,
        "public.link_visitor(gen_random_uuid(), gen_random_uuid())",
        "public.daily_cleanup()",
        `public.shop_activity('${SHOP}')`,
        `public.old_udhaar('${SHOP}')`,
        `public.lapsed_customers('${SHOP}')`,
        `public.month_report('${SHOP}', current_date)`,
      ]) {
        expect((await sql(ANON, `select ${call}`)).error, call).toMatch(denied);
      }
    }));
});

describe("an owner can't raise their own rights", () => {
  it.each([
    ["their plan", "update public.businesses set plan = 'pro'"],
    ["their plan's end date", "update public.businesses set plan_expires_at = null"],
    ["the business owner", `update public.businesses set owner_id = '${OWNER_B}'`],
    ["their role", "update public.profiles set role = 'admin'"],
    ["a plan payment's status", "update public.plan_payments set status = 'verified'"],
    ["the audit log", "delete from public.audit_log"],
  ])("can't change %s", (_what, statement) =>
    rolledBack(db, async (sql) => {
      expect((await sql(A, statement)).error).toMatch(denied);
    }),
  );

  it("can't send a payment as already verified, or use the admin functions", () =>
    rolledBack(db, async (sql) => {
      const verified = await sql(
        A,
        "insert into public.plan_payments (business_id, plan, amount_paise, reference, status) values ($1, 'pro', 1, '412345678901', 'verified')",
        [SHOP],
      );
      expect(verified.error).toMatch(denied);
      expect((await sql(A, `select public.admin_set_business_plan('${SHOP}', 'pro', null)`)).error).toBe("Admin only");
      expect((await sql(A, "select * from public.admin_list_businesses('')")).error).toBe("Admin only");
    }));

  it("gets one business, which starts on the free plan", () =>
    rolledBack(db, async (sql) => {
      await sql("postgres", "insert into auth.users (id, email) values ($1, 'new@example.com')", [NEW_USER]);
      const create = (slug: string) =>
        sql(owner(NEW_USER), "insert into public.businesses (owner_id, name, slug, type) values ($1, 'New', $2, 'shop') returning plan", [
          NEW_USER,
          slug,
        ]);
      expect((await create("new-shop")).rows[0].plan).toBe("free");
      expect((await create("new-shop-2")).error).toMatch(/businesses_one_per_owner/);
      const asPro = await sql(
        owner(NEW_USER),
        "insert into public.businesses (owner_id, name, slug, type, plan) values ($1, 'x', 'pro-shop', 'shop', 'pro')",
        [NEW_USER],
      );
      expect(asPro.error).toMatch(denied);
    }));

  it("can't create a business as a Supabase anonymous sign-in", () =>
    rolledBack(db, async (sql) => {
      await sql("postgres", "insert into auth.users (id, email) values ($1, null)", [NEW_USER]);
      const r = await sql(
        owner(NEW_USER, { is_anonymous: true }),
        "insert into public.businesses (owner_id, name, slug, type) values ($1, 'x', 'anon-shop', 'shop')",
        [NEW_USER],
      );
      expect(r.error).toMatch(/row-level security/);
    }));

  it("only changes an order's status and payment status; orders come from the shop page", () =>
    rolledBack(db, async (sql) => {
      const add = await sql(
        A,
        "insert into public.orders (business_id, customer_name, customer_phone, items, total_paise) values ($1, 'x', '9000000009', '[]', 0)",
        [SHOP],
      );
      expect(add.error).toMatch(denied);
      expect((await sql(A, "update public.orders set items = '[]', total_paise = 0")).error).toMatch(denied);
      expect((await sql(A, "delete from public.orders")).error).toMatch(denied);
      expect(await sql(A, "update public.orders set status = 'confirmed', payment_status = 'paid'")).toMatchObject({
        affected: 1,
        error: undefined,
      });
    }));
});

describe("Storage", () => {
  const photo = (folder: string, name = crypto.randomUUID()) => `${folder}/${name}.webp`;
  const upload = (sql: Sql, bucket: string, name: string, who = A) =>
    sql(who, "insert into storage.objects (bucket_id, name) values ($1, $2)", [bucket, name]);
  const files = (sql: Sql, bucket: string, n: number) =>
    sql(
      "postgres",
      `insert into storage.objects (bucket_id, name) select $1, $2 || '/' || gen_random_uuid() || '.webp' from generate_series(1, ${n})`,
      [bucket, SHOP],
    );

  it("keeps stored files small and refuses SVG", () =>
    rolledBack(db, async (sql) => {
      const buckets = await sql("postgres", "select id, file_size_limit::int as size, allowed_mime_types as types from storage.buckets order by id");
      expect(buckets.rows).toEqual([
        { id: "plan-payment-proofs", size: 524288, types: ["image/jpeg", "image/png", "image/webp"] },
        { id: "product-images", size: 524288, types: ["image/jpeg", "image/png", "image/webp"] },
      ]);
    }));

  it("lets an owner add photos named like the app does, only in their own folder", () =>
    rolledBack(db, async (sql) => {
      const id = crypto.randomUUID();
      expect((await upload(sql, "product-images", `${SHOP}/${id}.webp`)).error).toBeUndefined();
      expect((await upload(sql, "product-images", `${SHOP}/${id}-thumb.webp`)).error).toBeUndefined();
      expect((await upload(sql, "product-images", `${SHOP}/${id}.jpg`)).error).toBeUndefined();
      for (const name of [
        photo(SERVICE),
        `${SHOP}/${id}.svg`,
        `${SHOP}/${id}.png`,
        `${SHOP}/page.html`,
        `${SHOP}/x/${id}.webp`,
        `${id}.webp`,
      ]) {
        expect((await upload(sql, "product-images", name)).error, name).toMatch(/row-level security/);
      }
      expect((await upload(sql, "product-images", photo(SHOP), ANON)).error).toMatch(/row-level security/);
    }));

  it("caps product photos per business on the free plan", () =>
    rolledBack(db, async (sql) => {
      await files(sql, "product-images", 59);
      expect((await upload(sql, "product-images", photo(SHOP))).error).toBeUndefined(); // the 60th
      expect((await upload(sql, "product-images", photo(SHOP))).error).toMatch(/row-level security/);
      await sql("postgres", "update public.businesses set plan = 'pro', plan_expires_at = null where id = $1", [SHOP]);
      expect((await upload(sql, "product-images", photo(SHOP))).error).toBeUndefined();
    }));

  it("caps payment screenshots that no payment points at", () =>
    rolledBack(db, async (sql) => {
      await files(sql, "plan-payment-proofs", 9);
      const tenth = photo(SHOP);
      expect((await upload(sql, "plan-payment-proofs", tenth)).error).toBeUndefined();
      expect((await upload(sql, "plan-payment-proofs", photo(SHOP))).error).toMatch(/row-level security/);
      // Once a payment points at a screenshot, it no longer counts, and it can't be deleted.
      const sent = await sql(
        A,
        "insert into public.plan_payments (business_id, plan, amount_paise, reference, screenshot_path) values ($1, 'lite', 49900, '412345678901', $2)",
        [SHOP, tenth],
      );
      expect(sent.error).toBeUndefined();
      expect((await upload(sql, "plan-payment-proofs", photo(SHOP))).error).toBeUndefined();
      const remove = (name: string) => sql(A, "delete from storage.objects where bucket_id = 'plan-payment-proofs' and name = $1", [name]);
      expect(await remove(tenth)).toMatchObject({ affected: 0, error: undefined });
      const loose = (await sql("postgres", "select name from storage.objects where name <> $1 limit 1", [tenth])).rows[0].name;
      expect(await remove(loose)).toMatchObject({ affected: 1 });
    }));

  it("doesn't let other owners or anon read payment screenshots", () =>
    rolledBack(db, async (sql) => {
      await files(sql, "plan-payment-proofs", 1);
      const read = "select count(*)::int as n from storage.objects where bucket_id = 'plan-payment-proofs'";
      expect((await sql(A, read)).rows[0].n).toBe(1);
      expect((await sql(owner(OWNER_B), read)).rows[0].n).toBe(0);
      expect((await sql(ANON, read)).rows[0].n).toBe(0);
    }));
});
