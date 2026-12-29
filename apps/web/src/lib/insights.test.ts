// Links, visits, roles, tasks and reports (request: shopkeeper intelligence).
import { afterEach, describe, expect, it, vi } from "vitest";
import { activityText } from "./activity";
import { cleanMaps, cleanSocial, directionsUrl, parsePlace } from "./links";
import { comeBackMessage, STOP } from "./reminders";
import { lastMonths, monthName, percent, reportCsv, type MonthReport } from "./reports";
import { pageRole, roleAllows, sectionsFor } from "./sections";
import { buildTasks, type TaskData } from "./tasks";

afterEach(() => vi.unstubAllGlobals());

describe("social and map links", () => {
  it("accepts how people really write them, and cleans them", () => {
    expect(cleanSocial("instagram_url", "@sharma.kirana")).toBe("https://instagram.com/sharma.kirana");
    expect(cleanSocial("instagram_url", "https://www.instagram.com/sharma?igsh=abc")).not.toContain("igsh");
    expect(cleanSocial("youtube_url", "youtube.com/@sharma")).toContain("youtube.com/@sharma");
  });
  it("refuses scripts and copycat sites", () => {
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "https://instagram.com.evil.example/a", "https://evil.example/instagram.com/a", "https://user:pw@instagram.com/a"])
      expect(cleanSocial("instagram_url", bad), bad).toBeNull();
    for (const bad of ["javascript:alert(1)", "https://google.com.evil.example/maps/x", "https://evil.example/maps"]) expect(cleanMaps(bad), bad).toBeNull();
    expect(cleanMaps("https://maps.app.goo.gl/AbC123")).toBe("https://maps.app.goo.gl/AbC123");
  });
  it("reads a map pin", () => {
    expect(parsePlace("18.5074, 73.8077")).toEqual({ lat: 18.5074, lng: 73.8077 });
    expect(parsePlace("abc")).toBeNull();
    expect(parsePlace("99, 200")).toBeNull();
    expect(directionsUrl({ lat: null, lng: null, maps_url: null, address: null, city: "Pune", name: "X", pincode: null } as never)).toBeNull();
  });
});

describe("what each role sees", () => {
  const labels = (role: "owner" | "manager" | "staff") => sectionsFor("shop", role).map((s) => s.label);
  it("keeps settings and plans for the owner, and money away from staff", () => {
    expect(labels("owner")).toEqual(expect.arrayContaining(["Settings", "Plans", "Payments", "Reports"]));
    expect(labels("manager")).not.toEqual(expect.arrayContaining(["Settings"]));
    expect(labels("manager")).not.toContain("Plans");
    expect(labels("staff")).toEqual(["Today", "Products", "Orders"]);
  });
  it("decides the same for a page opened by its address", () => {
    const may = (role: "manager" | "staff", path: string) => roleAllows(role, pageRole(path));
    expect(may("manager", "/dashboard/settings/payment")).toBe(false);
    expect(may("manager", "/dashboard/settings/staff")).toBe(false);
    expect(may("manager", "/dashboard/settings/share")).toBe(true);
    expect(may("staff", "/dashboard/products")).toBe(true);
    expect(may("staff", "/dashboard/products/new")).toBe(false);
    expect(may("staff", "/dashboard/customers/1")).toBe(false);
    expect(may("staff", "/dashboard/dues")).toBe(false);
    expect(may("staff", "/dashboard/orders/1")).toBe(true);
  });
});

describe("Aaj ka kaam", () => {
  const due = (id: string, due_date: string, status = "pending", customer = id) => ({ id, due_date, status, customer: { id: customer } });
  const data = (d: object) => ({ claims: [], orders: [], dues: [], udhaar: [], lapsed: [], ...d }) as unknown as TaskData;
  it("puts waiting money and orders first, then the latest reminders", () => {
    const tasks = buildTasks(
      data({
        claims: [{ id: "1" }], orders: [{ id: "2" }],
        dues: [due("a", "2026-12-29"), due("b", "2026-12-20")],
        udhaar: [{ customer_id: "u" }], lapsed: [{ customer_id: "l" }],
      }),
      "2026-12-29",
    );
    expect(tasks.map((t) => t.key)).toEqual(["p1", "o2", "db", "da", "uu", "bl"]);
  });
  it("leaves out what is done for today, and asks one person once", () => {
    const tasks = buildTasks(
      data({ dues: [due("a", "2026-12-29", "sent"), due("b", "2026-12-30", "snoozed"), due("c", "2026-12-29", "snoozed", "x")], udhaar: [{ customer_id: "y" }], lapsed: [{ customer_id: "x" }, { customer_id: "y" }] }),
      "2026-12-29",
    );
    expect(tasks.map((t) => t.key)).toEqual(["dc", "uy"]);
    expect(buildTasks(data({}), "2026-12-29")).toEqual([]);
  });
  it("the come-back message is polite and lets the customer say STOP", () => {
    vi.stubGlobal("window", { location: { origin: "https://linkifykart.com" } });
    const text = comeBackMessage("Ramesh", "2026-11-01", { name: "Sharma Kirana", slug: "sharma-kirana", upi_id: null, message_templates: {} }, "2026-12-29");
    expect(text).toContain("Namaste Ramesh ji, Sharma Kirana se.");
    expect(text).toContain("https://linkifykart.com/s/sharma-kirana");
    expect(text.endsWith(STOP)).toBe(true);
    expect(text).not.toMatch(/[{}[\]]|undefined|null/);
  });
});

describe("reports", () => {
  const report: MonthReport = {
    orders: 3, orders_paise: 100050, jobs: 0, jobs_paise: 0, received_paise: 5000, buyers: 3, repeat_buyers: 1, reminders_sent: 4, came_back: 1, came_back_paise: 20000,
    products: [{ name: '=HYPERLINK("x")', qty: 2, paise: 100050 }], months: [],
  };
  it("writes a CSV that opens in Excel and runs no formulas", () => {
    const csv = reportCsv("2026-12-01", report);
    expect(csv).toContain("Report,December 2026");
    expect(csv).toContain("Kul bikri (Rs),1000.50");
    expect(csv).toContain("Dobara aane wale (%),33");
    expect(csv).toContain(`"'=HYPERLINK`);
  });
  it("counts months back over new year, and never divides by zero", () => {
    expect(lastMonths("2027-02-05").slice(0, 3)).toEqual(["2027-02-01", "2027-01-01", "2026-12-01"]);
    expect(lastMonths("2026-12-29")).toHaveLength(12);
    expect(monthName("2026-12-01")).toBe("December 2026");
    expect(percent(0, 0)).toBe(0);
  });
});

describe("the log", () => {
  it("says who did what in plain words", () => {
    expect(activityText({ action: "price_changed", details: { name: "Atta", old: 25000, new: 26000 } })).toBe("Atta: rate ₹250 se ₹260 kiya");
    expect(activityText({ action: "order_status", details: { code: "3F9A2C", old: "new", new: "confirmed" } })).toBe("Order #3F9A2C: New se Confirmed");
    expect(activityText({ action: "something_new", details: {} })).toBe("something new");
  });
});
