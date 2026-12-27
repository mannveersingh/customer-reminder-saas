import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CUSTOMER_LIMITS } from "./business";
import { MAX_IMPORT_ROWS, readCustomerCsv } from "./customers";

describe("readCustomerCsv", () => {
  it("maps columns by header name, in any order", () => {
    const result = readCustomerCsv("Mobile Number,Address,Customer Name\n+91 98765 43210,Pune,Ramesh\n");
    expect(result.rows).toEqual([{ line: 2, name: "Ramesh", phone: "9876543210", address: "Pune" }]);
    expect(result.problems).toEqual([]);
  });

  it("assumes name, phone, address when there is no header", () => {
    const result = readCustomerCsv("Ramesh,9876543210\nSunita,9000000002,Lane 1\n");
    expect(result.rows.map((r) => [r.line, r.name, r.address])).toEqual([
      [1, "Ramesh", null],
      [2, "Sunita", "Lane 1"],
    ]);
  });

  it("reports bad rows and repeated numbers with sheet line numbers", () => {
    const csv = ["name,phone", "Ramesh,9876543210", ",9000000001", "Bad Phone,12345", "Ramesh Again,09876543210"].join("\n");
    const result = readCustomerCsv(csv);
    expect(result.rows.map((r) => r.line)).toEqual([2]);
    expect(result.problems).toEqual([
      { line: 3, reason: "Enter the customer's name" },
      { line: 4, reason: "Enter a 10-digit mobile number starting with 6, 7, 8 or 9" },
      { line: 5, reason: "Same phone number as line 2" },
    ]);
    expect(result.total).toBe(4);
  });

  it("refuses very large files", () => {
    const rows = Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => `C${i},${7000000000 + i}`);
    expect(readCustomerCsv(rows.join("\n")).error).toContain(String(MAX_IMPORT_ROWS));
  });
});

describe("plan limits", () => {
  it("match the database trigger", () => {
    const sql = readFileSync(new URL("../../../../supabase/migrations/0001_init.sql", import.meta.url), "utf8");
    const m = sql.match(/when 'customers' then case v_plan when 'free' then (\d+) when 'lite' then (\d+) end/);
    expect(m).not.toBeNull();
    expect(CUSTOMER_LIMITS).toEqual({ free: Number(m![1]), lite: Number(m![2]), pro: null });
  });
});
