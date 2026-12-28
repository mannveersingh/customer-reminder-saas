import type { PostgrestError } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { dbErrorMessage } from "./errors";

const dbError = (code: string, message = "") => ({ code, message, details: "", hint: "", name: "PostgrestError" }) as PostgrestError;

describe("plan limit error handling", () => {
  it("shows the database's plan limit message as it is", () => {
    const limit = "Plan limit reached: the free plan allows 50 customers. Upgrade your plan to add more.";
    expect(dbErrorMessage(dbError("P0001", limit))).toBe(limit);
  });

  it("never shows other database errors, which can name tables or values", () => {
    const leak = 'new row for relation "customers" violates check constraint "customers_phone_check"';
    expect(dbErrorMessage(dbError("23514", leak))).toBe("Something went wrong. Please try again.");
    expect(dbErrorMessage(dbError("42501", "permission denied for table businesses"))).toBe("You are not allowed to do this.");
    expect(dbErrorMessage(dbError("", "TypeError: Failed to fetch"))).toBe("No internet connection. Please check and try again.");
  });

  it("lets a screen choose its own text for a code", () => {
    expect(dbErrorMessage(dbError("23505", "duplicate key"), { "23505": "This link is already taken." })).toBe(
      "This link is already taken.",
    );
  });
});
