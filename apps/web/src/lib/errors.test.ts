import type { PostgrestError } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { dbErrorMessage, PROBLEM_MESSAGES, problemOf } from "./errors";

const dbError = (code: string, message = "") => ({ code, message, details: "", hint: "", name: "PostgrestError" }) as PostgrestError;

describe("plan limit error handling", () => {
  it("shows the database's plan limit message as it is", () => {
    const limit = "Plan limit reached: the free plan allows 50 customers. Upgrade your plan to add more.";
    expect(dbErrorMessage(dbError("P0001", limit))).toBe(limit);
  });

  it("never shows other database errors, which can name tables or values", () => {
    const leak = 'new row for relation "customers" violates check constraint "customers_phone_check"';
    expect(dbErrorMessage(dbError("23514", leak))).toBe("Kuch gadbad hui. Phir try karo.");
    expect(dbErrorMessage(dbError("42501", "permission denied for table businesses"))).toBe("Aap ye nahi kar sakte.");
    vi.stubGlobal("navigator", { onLine: false });
    expect(dbErrorMessage(dbError("", "TypeError: Failed to fetch"))).toBe("Internet nahi chal raha. Check karo aur phir try karo.");
    vi.stubGlobal("navigator", { onLine: true });
    expect(dbErrorMessage(dbError("", "TypeError: Failed to fetch"))).toBe(PROBLEM_MESSAGES.blocked);
    vi.unstubAllGlobals();
  });

  it("lets a screen choose its own text for a code", () => {
    expect(dbErrorMessage(dbError("23505", "duplicate key"), { "23505": "This link is already taken." })).toBe(
      "This link is already taken.",
    );
  });
});

describe("why a request failed", () => {
  it.each([
    ["PGRST202", "Could not find the function public.my_businesses", "setup"],
    ["PGRST205", "Could not find the table 'public.shop_visits'", "setup"],
    ["PGRST204", "Could not find the 'category' column", "setup"],
    ["42703", "column businesses.logo_path does not exist", "setup"],
    ["PGRST301", "JWT expired", "login"],
    ["42501", "permission denied", "denied"],
    ["57014", "statement timeout", "server"],
    ["", "<html>502 Bad Gateway</html>", "server"],
    ["", "TypeError: Failed to fetch", "blocked"],
  ])("%s %s: %s", (code, message, kind) => {
    vi.stubGlobal("navigator", { onLine: true });
    expect(problemOf({ code, message })).toBe(kind);
    vi.unstubAllGlobals();
  });

  it("only blames the internet when the internet is off", () => {
    for (const [kind, text] of Object.entries(PROBLEM_MESSAGES)) if (!["offline", "blocked", "server"].includes(kind)) expect(text).not.toMatch(/internet/i);
  });
});
