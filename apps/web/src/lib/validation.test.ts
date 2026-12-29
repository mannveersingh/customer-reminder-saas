import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  RESERVED_SLUGS,
  emailSchema,
  fieldErrors,
  mobileSchema,
  orderCustomerSchema,
  orderUtrSchema,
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
    expect(slugify("x".repeat(60) + " shop")).toHaveLength(30);
  });

  it.each(["sharma-kirana", "abc", "shop-24x7", "a".repeat(30)])("accepts %s", (slug) => {
    expect(slugSchema.safeParse(slug).success).toBe(true);
  });

  it.each(["ab", "Sharma", "sharma--kirana", "-sharma", "sharma-", "sharma kirana", "a".repeat(31), "pricing", "admin", "login", "paytm", "customer-care"])(
    "rejects %s",
    (slug) => {
      expect(slugSchema.safeParse(slug).success).toBe(false);
    },
  );

  it("blocks the same reserved words as the database", () => {
    // The newest migration with the list: later files replace the rule.
    const dir = new URL("../../../../supabase/migrations/", import.meta.url);
    const sql = readdirSync(dir)
      .filter((f) => f.endsWith(".sql"))
      .sort()
      .map((f) => readFileSync(new URL(f, dir), "utf8"))
      .filter((text) => /p_slug = any \(array\[/.test(text))
      .at(-1)!;
    const list = sql.match(/p_slug = any \(array\[([^\]]*)\]/)?.[1] ?? "";
    const dbWords = [...list.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    expect(dbWords.length).toBeGreaterThan(0);
    expect([...RESERVED_SLUGS].sort()).toEqual(dbWords.sort());
  });
});

describe("public order form", () => {
  const order = (name: string, address = "") => orderCustomerSchema.safeParse({ name, phone: "9876543210", address });

  it.each(["Ramesh Kumar", "राम शर्मा", "முருகன்", "S. K. D'Souza", "Anil-Kumar", "Ramesh (Bunty)", "Flat 12, Ravi"])(
    "accepts the name %s",
    (name) => {
      expect(order(name).success).toBe(true);
    },
  );

  it.each(["https://bit.ly/x", "Ramesh: KYC karo", "Ramesh!", "₹1 refund", "Ramesh <b>", "   "])("refuses the name %s", (name) => {
    expect(order(name).success).toBe(false);
  });

  it("puts name and address on one line, without hidden direction marks", () => {
    const parsed = orderCustomerSchema.parse({
      name: "  Ramesh\nKumar\u202E ",
      phone: "+91 98765 43210",
      address: "Flat 2,\r\nLane 4\t Kothrud\u2066",
    });
    expect(parsed).toEqual({ name: "Ramesh Kumar", phone: "9876543210", address: "Flat 2, Lane 4 Kothrud" });
  });

  it("limits the address to 500 letters", () => {
    expect(order("Ramesh", "a".repeat(500)).success).toBe(true);
    expect(order("Ramesh", "a".repeat(501)).success).toBe(false);
  });
});

describe("order email and UTR", () => {
  const email = (value?: string) => orderCustomerSchema.safeParse({ name: "Ramesh", phone: "9876543210", address: "", email: value });

  it("takes an order with, without and with an empty email", () => {
    expect(email(" Ramesh@Example.com ").data?.email).toBe("ramesh@example.com");
    expect(email("").data?.email).toBe("");
    expect(email(undefined).success).toBe(true);
    expect(email("ramesh@").success).toBe(false);
  });

  it.each([
    ["4123 4567 8901", "412345678901"],
    ["sbin0n2026123456789", "SBIN0N2026123456789"],
  ])("takes the UTR %s", (typed, stored) => expect(orderUtrSchema.parse(typed)).toBe(stored));

  it.each(["", "12345678901", "1".repeat(23), "4123-4567-8901", "ABCDEFGHIJKL"])("refuses the UTR %j", (typed) =>
    expect(orderUtrSchema.safeParse(typed).success).toBe(false),
  );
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
      email: "Sahi email daalo",
      password: "Password kam se kam 8 akshar ka rakho",
      confirm: "Dono password alag hain",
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
