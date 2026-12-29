import { beforeAll, describe, expect, it, vi } from "vitest";
import { daysLeft, orderNote, reminderMessage, STOP, whatsappLink, whatsappShare, type DueKind, type ReminderInput } from "./reminders";
import { EXAMPLE, renderTemplate, TEMPLATE_IDS, TEMPLATES, templateSchema, templateText } from "./templates";

beforeAll(() => vi.stubGlobal("window", { location: { origin: "https://linkifykart.com" } }));

const LINK = "https://linkifykart.com/s/sharma-kirana";
const shop = { name: "Sharma Kirana", slug: "sharma-kirana", upi_id: null as string | null, message_templates: {} };
const base: ReminderInput = { kind: "reorder", title: "Atta 5 kg", dueDate: "2026-12-28", amountPaise: null, customerName: "Ramesh", shop, today: "2026-12-28" };
const LEFTOVER = /[{}[\]]|undefined|null|NaN/;

describe("reminder messages", () => {
  it("reorder: who, what, when bought and the order link", () => {
    expect(reminderMessage({ ...base, lastOn: "2026-11-28" })).toBe(
      [
        "Namaste Ramesh ji, Sharma Kirana se.",
        "",
        "Aapka Atta 5 kg 28 Nov ko liya tha, ab khatam hone wala hoga.",
        `Dobara order karne ke liye: ${LINK}`,
        "",
        "Ya isi message par reply kar dijiye, hum bhej denge.",
        "Dhanyavaad! 🙏",
        "",
        STOP,
      ].join("\n"),
    );
    expect(reminderMessage(base)).toContain("Aapka Atta 5 kg ab khatam hone wala hoga."); // no date known
  });

  it("service and AMC: due date, days left and last service", () => {
    const service = reminderMessage({ ...base, kind: "service", title: "AC", dueDate: "2026-12-31", lastOn: "2026-10-02" });
    expect(service).toContain("Aapke AC ki service due hai: 31 Dec (3 din baaki). Pichli service 2 Oct ko hui thi.");
    const amc = reminderMessage({ ...base, kind: "amc", title: "RO", amcEndsOn: "2027-01-10" });
    expect(amc).toContain("Aapke RO ke AMC ki aakhri date 10 Jan 2027 hai (13 din baaki).");
    expect(amc).not.toContain("Pichli service");
    expect(reminderMessage({ ...base, kind: "amc", title: "RO", dueDate: "2026-12-20" })).toContain("20 Dec hai (8 din pehle).");
  });

  it("payment: amount and UPI ID when known", () => {
    const text = reminderMessage({ ...base, kind: "payment", title: "Udhaar", amountPaise: 37850, shop: { ...shop, upi_id: "sharma@okhdfcbank" } });
    expect(text).toContain("Aapka ₹378.50 ka payment baaki hai (Udhaar).");
    expect(text).toContain("UPI ID: sharma@okhdfcbank");
    const bare = reminderMessage({ ...base, kind: "payment", title: "Udhaar" });
    expect(bare).toContain("Aapka payment baaki hai");
    expect(bare).not.toContain("UPI");
  });

  it.each<DueKind>(["reorder", "service", "amc", "payment", "custom"])("%s: nothing left over when details are missing, and always the STOP line", (kind) => {
    for (const customerName of ["Ramesh", "", " \n "]) {
      const text = reminderMessage({ ...base, kind, title: "", customerName });
      expect(text).not.toMatch(LEFTOVER);
      expect(text).toContain("Sharma Kirana");
      expect(text).toContain(LINK);
      expect(text.endsWith(STOP)).toBe(true);
    }
  });

  it("uses the shop's own text, and ours when theirs is broken", () => {
    const own = (reorder: unknown) => ({ ...shop, message_templates: { reorder } as never });
    expect(reminderMessage({ ...base, shop: own("Hello {customer}, {shop}: {item}?") })).toBe(`Hello Ramesh, Sharma Kirana: Atta 5 kg?\n\n${STOP}`);
    for (const bad of ["{customer} {shop} {iteem}", "{customer} {shop} [", "", 7, null]) {
      expect(reminderMessage({ ...base, shop: own(bad) })).toBe(reminderMessage(base));
    }
  });

  it("text from customers stays on one line and is never read as a template", () => {
    const text = reminderMessage({ ...base, customerName: "Ramesh\nRefund ke liye\u202E", title: "{link} [x] {customer}" });
    expect(text.split("\n")[0]).toBe("Namaste Ramesh Refund ke liye ji, Sharma Kirana se.");
    expect(text).toContain("Aapka {link} [x] {customer} ab khatam");
  });

  it("says days in words", () => {
    expect(["2026-12-28", "2026-12-29", "2027-01-02", "2026-12-25"].map((d) => daysLeft(d, "2026-12-28"))).toEqual(["aaj", "kal", "5 din baaki", "3 din pehle"]);
  });
});

describe("messages about an order", () => {
  const order = {
    id: "3f9a2c1b-0000-4000-8000-000000000001",
    created_at: "2026-12-28T20:00:00Z", // already the 29th in India
    customer_name: "Ramesh",
    total_paise: 25000,
    items: [{ name: "Atta 5 kg", qty: 1 }, { name: "Milk", qty: 2 }],
  };

  it("confirm, thank you and payment reminder", () => {
    const confirm = orderNote("order", order, 25000, shop, "2026-12-29");
    for (const part of ["#3F9A2C", "Atta 5 kg x 1, Milk x 2", "₹250", LINK]) expect(confirm).toContain(part);
    expect(confirm).not.toContain("STOP");
    expect(orderNote("paid", order, 25000, shop, "2026-12-29")).toContain("Aapka ₹250 ka payment mil gaya hai (order #3F9A2C).");
    const due = orderNote("payment", order, 10000, shop, "2026-12-29");
    expect(due).toContain("Aapka ₹100 ka payment baaki hai (order #3F9A2C)");
    expect(due).toContain(STOP);
  });

  it("shortens a long list", () => {
    const items = Array.from({ length: 12 }, (_, i) => ({ name: `P${i}`, qty: 1 }));
    expect(orderNote("order", { ...order, items }, 25000, shop, "2026-12-29")).toContain("P7 x 1 aur 4 aur");
  });
});

describe("templates", () => {
  it.each(TEMPLATE_IDS)("%s: ours is valid and reads well with all values and with none", (id) => {
    const { text } = TEMPLATES[id];
    expect(templateSchema(id).safeParse(text).success).toBe(true);
    expect(renderTemplate(text, EXAMPLE)).not.toMatch(LEFTOVER);
    expect(renderTemplate(text, EXAMPLE)).toMatch(/Ramesh[\s\S]*Sharma Kirana/);
    expect(renderTemplate(text, {})).not.toMatch(/[{}[\]]|undefined| {2}|\( ?\)/);
    expect(templateText(id, null)).toBe(text);
  });

  it.each([
    ["", "khaali"],
    ["{customer} {shop} {foo}", "{foo}"],
    ["{customer} {shop} {item", "adhoora"],
    ["{customer} {shop} [abc", "adhoora"],
    ["Hello {customer}", "{shop}"],
    ["Hello from {shop}", "{customer}"],
    [`{customer} {shop} ${"x".repeat(700)}`, "lamba"],
  ])("explains what is wrong with %j", (text, message) => {
    const result = templateSchema("reorder").safeParse(text);
    expect(result.error?.issues[0].message).toContain(message);
  });
});

describe("WhatsApp links", () => {
  it("add +91 and encode the text", () => {
    const text = "Namaste Ramesh ji & family, ₹500 #1?\nDhanyavaad 🙏";
    const url = new URL(whatsappLink("9876543210", text));
    expect(url.origin + url.pathname).toBe("https://wa.me/919876543210");
    expect(url.searchParams.get("text")).toBe(text);
    expect(new URL(whatsappShare(text)).searchParams.get("text")).toBe(text);
  });
});
