import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  RESERVED_SLUGS,
  emailSchema,
  fieldErrors,
  mobileSchema,
  signupSchema,
  slugSchema,
  slugify,
  upiSchema,
} from "./validation";

describe("mobile numbers", () => {
  it.each([
    ["9876543210", "9876543210"],
    ["+91 98765 43210", "9876543210"],
    ["+91-98765-43210", "9876543210"],
    ["919876543210", "9876543210"],
    ["098765 43210", "9876543210"],
    ["6000000000", "6000000000"],
  ])("accepts %s", (input, expected) => {
    expect(mobileSchema.parse(input)).toBe(expected);
  });

  it.each(["5876543210", "987654321", "98765432101", "98765abc10", "+1 9876543210", ""])("rejects %s", (input) => {
    expect(mobileSchema.safeParse(input).success).toBe(false);
  });
});

describe("slugs", () => {
  it("makes a link from a business name", () => {
    expect(slugify("Sharma Kirana Store!")).toBe("sharma-kirana-store");
    expect(slugify("  A1 -- Dairy & Sweets ")).toBe("a1-dairy-sweets");
    expect(slugify("शर्मा किराना")).toBe(""); // non-English names need a typed link
    expect(slugify("x".repeat(60) + " shop")).toHaveLength(50);
  });

  it.each(["sharma-kirana", "abc", "shop-24x7", "a".repeat(50)])("accepts %s", (slug) => {
    expect(slugSchema.safeParse(slug).success).toBe(true);
  });

  it.each(["ab", "Sharma", "sharma--kirana", "-sharma", "sharma-", "sharma kirana", "a".repeat(51), "admin", "login"])(
    "rejects %s",
    (slug) => {
      expect(slugSchema.safeParse(slug).success).toBe(false);
    },
  );

  it("blocks the same reserved words as the database", () => {
    const sql = readFileSync(new URL("../../../../supabase/migrations/0001_init.sql", import.meta.url), "utf8");
    const list = sql.match(/slug not in \(([^)]*)\)/)?.[1] ?? "";
    const dbWords = [...list.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    expect(dbWords.length).toBeGreaterThan(0);
    expect([...RESERVED_SLUGS].sort()).toEqual(dbWords.sort());
  });
});

describe("UPI ID", () => {
  it("treats empty as no UPI ID", () => {
    expect(upiSchema.parse("   ")).toBeNull();
  });

  it.each(["sharma@okhdfcbank", "98765.43210@ybl", "shop_1@paytm"])("accepts %s", (upi) => {
    expect(upiSchema.parse(` ${upi} `)).toBe(upi);
  });

  it.each(["sharma", "@okhdfcbank", "sharma@", "sharma@1bank", "sha rma@ybl"])("rejects %s", (upi) => {
    expect(upiSchema.safeParse(upi).success).toBe(false);
  });
});

describe("signup form", () => {
  it("cleans the email", () => {
    expect(emailSchema.parse("  Ramesh@Example.COM ")).toBe("ramesh@example.com");
  });

  it("shows one message per field", () => {
    const result = signupSchema.safeParse({ email: "bad", password: "short", confirm: "other" });
    expect(result.success).toBe(false);
    expect(fieldErrors(result.error!)).toEqual({
      email: "Enter a valid email address",
      password: "Password must be at least 8 characters",
      confirm: "Passwords do not match",
    });
  });

  it("accepts a good signup", () => {
    const result = signupSchema.safeParse({ email: "a@b.in", password: "long enough", confirm: "long enough" });
    expect(result.success).toBe(true);
  });

  it("rejects passwords over 72 characters", () => {
    const long = "x".repeat(73);
    expect(signupSchema.safeParse({ email: "a@b.in", password: long, confirm: long }).success).toBe(false);
  });
});
