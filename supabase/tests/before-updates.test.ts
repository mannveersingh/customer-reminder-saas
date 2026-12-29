// The app must open on a project where the newest migrations were not run yet: everything that
// the owner's dashboard needs to open exists after 0008, and running the rest later keeps it.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { OWNER_A, startDatabase } from "./db";

const NEEDED = [
  "select * from businesses where owner_id = auth.uid()",
  "select * from orders limit 1",
  "select * from products limit 1",
  "select balance_paise from customer_summary limit 1",
];

it("owner's shop, orders and products can be read after 0008, and still after each newer file", async () => {
  const db = await startDatabase("0008");
  const asOwner = (sql: string) =>
    db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true), set_config('role', 'authenticated', true)", [JSON.stringify({ sub: OWNER_A, role: "authenticated" })]);
      return (await tx.query(sql)).rows;
    });
  expect(await asOwner(NEEDED[0])).toHaveLength(1);
  for (const sql of NEEDED) await asOwner(sql);
  await expect(asOwner("select * from my_businesses()")).rejects.toThrow(/does not exist/);

  for (const file of ["0009_brand_product", "0010_staff_links", "0011_shop_insights", "0012_shop_domains"]) {
    const sql = readFileSync(new URL(`../migrations/${file}.sql`, import.meta.url), "utf8");
    await db.exec(sql);
    await db.exec(sql); // running a file twice is safe
    for (const sql of NEEDED) await asOwner(sql);
  }
  expect(await asOwner("select role from my_businesses()")).toEqual([{ role: "owner" }]);
});
