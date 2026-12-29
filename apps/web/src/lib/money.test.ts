import { describe, expect, it } from "vitest";
import { formatPaise, parseRupees } from "./money";

describe("parseRupees", () => {
  it.each([
    ["250", 25000],
    ["250.5", 25050],
    ["250.50", 25050],
    ["0.05", 5],
    ["₹1,250.75", 125075],
    [" 99 ", 9900],
    ["9999999.99", 999999999],
  ])("%s -> %i paise", (input, paise) => {
    expect(parseRupees(input)).toBe(paise);
  });

  it.each(["", "abc", "-5", "1.234", "12345678", "1e3", "250."])("rejects %s", (input) => {
    expect(parseRupees(input)).toBeNull();
  });

  it("never uses floating point: 0.1 + 0.2 style amounts stay exact", () => {
    expect(parseRupees("0.10")! + parseRupees("0.20")!).toBe(30);
    expect(parseRupees("12.99")).toBe(1299);
  });
});

describe("formatPaise", () => {
  it.each([
    [0, "₹0"],
    [37800, "₹378"],
    [37850, "₹378.50"],
    [5, "₹0.05"],
    [12345650, "₹1,23,456.50"],
    [-50000, "-₹500"],
  ])("%i -> %s", (paise, text) => {
    expect(formatPaise(paise)).toBe(text);
  });
});
