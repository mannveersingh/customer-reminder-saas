import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { AMC_REMINDER_DAYS, amcReminderDay, assetLabel, firstServiceDue } from "./assets";
import { reminderMessage } from "./reminders";
import { assetSchema, cancelReasonSchema, fieldErrors, jobSchema } from "./validation";

const today = "2026-12-28";

describe("machines", () => {
  it("names a machine like its reminders", () => {
    expect(assetLabel({ type: "AC", brand: "Voltas" })).toBe("Voltas AC");
    expect(assetLabel({ type: "RO", brand: "  " })).toBe("RO");
    expect(assetLabel({ type: "CCTV", brand: null })).toBe("CCTV");
  });

  it("works out the first service like the database: last service, else installed, else today", () => {
    const every90 = { service_interval_days: 90 };
    expect(firstServiceDue({ ...every90, last_service_on: "2026-12-01", installed_on: "2026-01-01" }, today)).toBe("2027-03-01");
    expect(firstServiceDue({ ...every90, last_service_on: null, installed_on: "2026-12-18" }, today)).toBe("2027-03-18");
    expect(firstServiceDue({ ...every90, last_service_on: null, installed_on: null }, today)).toBe("2027-03-28");
    expect(firstServiceDue({ service_interval_days: null, last_service_on: null, installed_on: null }, today)).toBeNull();
  });

  it("reminds about an AMC 15 days before it ends, like the database", () => {
    expect(amcReminderDay("2027-01-20")).toBe("2027-01-05");
    expect(amcReminderDay(null)).toBeNull();
    const sql = readFileSync(new URL("../../../../supabase/migrations/0005_service.sql", import.meta.url), "utf8");
    expect(sql).toContain(`v_amc     date := new.amc_expires_on - ${AMC_REMINDER_DAYS};`);
  });

  it("says the AMC end date, not the reminder date", () => {
    vi.stubGlobal("window", { location: { origin: "https://linkifykart.com" } });
    const text = reminderMessage({
      kind: "amc",
      title: "Voltas AC",
      dueDate: "2027-01-05", // the reminder
      amcEndsOn: "2027-01-20", // the AMC
      amountPaise: null,
      customerName: "Priya",
      shop: { name: "Cool Air", slug: "cool-air", upi_id: null, message_templates: {} },
      today,
    });
    expect(text).toContain("Aapke Voltas AC ke AMC ki aakhri date 20 Jan 2027 hai");
  });

  it("checks machine dates", () => {
    const base = { type: "AC", brand: "", model: "", installed_on: "", last_service_on: "", service_interval_days: "", amc_expires_on: "" };
    expect(assetSchema.parse(base)).toMatchObject({ type: "AC", brand: null, installed_on: null, service_interval_days: null });
    expect(assetSchema.parse({ ...base, service_interval_days: "90" }).service_interval_days).toBe(90);
    const bad = assetSchema.safeParse({ ...base, installed_on: "2099-01-01", service_interval_days: "0" });
    expect(fieldErrors(bad.error!)).toMatchObject({
      installed_on: "Aage ki date nahi chalegi",
      service_interval_days: "1 se 3650 din daalo, ya khali chhodo",
    });
    const early = assetSchema.safeParse({ ...base, installed_on: "2026-06-01", last_service_on: "2026-05-01" });
    expect(fieldErrors(early.error!).last_service_on).toBe("Last service, machine lagne se pehle ki nahi ho sakti");
    expect(assetSchema.safeParse({ ...base, type: "" }).success).toBe(false);
  });
});

describe("jobs", () => {
  const base = { customer_id: "c", asset_id: "", title: "AC service", scheduled_on: today, amount_paise: "", note: "" };

  it("treats an empty amount as no charge and an empty machine as none", () => {
    expect(jobSchema.parse(base)).toMatchObject({ amount_paise: 0, asset_id: null, note: null });
    expect(jobSchema.parse({ ...base, amount_paise: "0" }).amount_paise).toBe(0);
    expect(jobSchema.parse({ ...base, amount_paise: "600.50" }).amount_paise).toBe(60050);
  });

  it("rejects bad jobs", () => {
    const r = jobSchema.safeParse({ ...base, customer_id: "", title: " ", scheduled_on: "", amount_paise: "6oo" });
    expect(fieldErrors(r.error!)).toEqual({
      customer_id: "Customer chuno",
      title: "Kya kaam hai, likho",
      scheduled_on: "Date chuno",
      amount_paise: "Amount daalo, jaise 250 ya 250.50",
    });
    expect(cancelReasonSchema.safeParse("  ").success).toBe(false);
  });
});
