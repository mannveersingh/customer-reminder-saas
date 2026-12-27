import { afterEach, describe, expect, it, vi } from "vitest";
import { addDays, daysBetween, dayOf, dueGroup, dueLabel, formatDay, isValidDay, todayIST } from "./dates";

afterEach(() => vi.useRealTimers());

describe("dates", () => {
  it("uses India time for today", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-27T19:00:00Z")); // 00:30 on 28 Dec in India
    expect(todayIST()).toBe("2026-12-28");
  });

  it("adds days across months and years", () => {
    expect(addDays("2026-12-28", 7)).toBe("2027-01-04");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
    expect(daysBetween("2026-12-28", "2027-01-04")).toBe(7);
  });

  it("checks dates", () => {
    expect(isValidDay("2027-02-28")).toBe(true);
    expect(isValidDay("2027-02-30")).toBe(false);
    expect(isValidDay("28-12-2026")).toBe(false);
  });

  it("labels due dates", () => {
    const today = "2026-12-28";
    expect(dueLabel("2026-12-28", today)).toBe("Today");
    expect(dueLabel("2026-12-29", today)).toBe("Tomorrow");
    expect(dueLabel("2026-12-27", today)).toBe("Yesterday");
    expect(dueLabel("2026-12-25", today)).toBe("3 days late");
    expect(dueLabel("2026-12-31", today)).toBe("31 Dec");
    expect(formatDay("2027-01-05", today)).toBe("5 Jan 2027");
  });

  it("groups due dates", () => {
    const today = "2026-12-28";
    expect(dueGroup("2026-12-01", today)).toBe("overdue");
    expect(dueGroup("2026-12-28", today)).toBe("today");
    expect(dueGroup("2026-12-29", today)).toBe("week");
    expect(dueGroup("2027-01-04", today)).toBe("week");
    expect(dueGroup("2027-01-05", today)).toBe("later");
  });

  it("gives the India date of a timestamp", () => {
    expect(dayOf("2026-12-28T20:00:00Z")).toBe("2026-12-29");
  });
});
