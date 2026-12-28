import { describe, expect, it } from "vitest";
import { reminderMessage, whatsappLink, type ReminderInput } from "./reminders";

const base: ReminderInput = {
  kind: "reorder",
  title: "Atta 5 kg",
  dueDate: "2026-12-28",
  amountPaise: null,
  customerName: "Ramesh",
  businessName: "Sharma Kirana",
  upiId: null,
  today: "2026-12-28",
};
const STOP = "(Reminder band karne ke liye STOP likhein)";

describe("reminder messages", () => {
  it("reorder", () => {
    expect(reminderMessage(base)).toBe(
      `Namaste Ramesh ji, Sharma Kirana se. Aapka Atta 5 kg khatam hone wala hoga. Bhej dun? Reply karke bata dijiye. ${STOP}`,
    );
  });

  it("service", () => {
    expect(reminderMessage({ ...base, kind: "service", title: "AC" })).toBe(
      `Namaste Ramesh ji, Sharma Kirana se. Aapke AC ki service due hai. Kis din technician bhejun? ${STOP}`,
    );
  });

  it("amc, before and after the end date", () => {
    expect(reminderMessage({ ...base, kind: "amc", title: "RO", dueDate: "2027-01-10" })).toContain(
      "Aapke RO ka AMC 10 Jan 2027 ko khatam ho raha hai. Renew karwana hai?",
    );
    expect(reminderMessage({ ...base, kind: "amc", title: "RO", dueDate: "2026-12-20" })).toContain(
      "ka AMC 20 Dec ko khatam ho gaya hai.",
    );
  });

  it("payment with amount and UPI", () => {
    expect(reminderMessage({ ...base, kind: "payment", title: "Udhaar", amountPaise: 37850, upiId: "sharma@okhdfcbank" })).toBe(
      `Namaste Ramesh ji, Sharma Kirana se. Aapka ₹378.50 ka payment baaki hai. Jab suvidha ho, UPI (sharma@okhdfcbank) ya cash se de dijiye. Dhanyavaad! ${STOP}`,
    );
  });

  it("payment without amount or UPI", () => {
    expect(reminderMessage({ ...base, kind: "payment", title: "Udhaar" })).toBe(
      `Namaste Ramesh ji, Sharma Kirana se. Aapka payment baaki hai. Jab suvidha ho, de dijiye. Dhanyavaad! ${STOP}`,
    );
  });

  it("custom", () => {
    expect(reminderMessage({ ...base, kind: "custom", title: "Gas booking" })).toBe(
      `Namaste Ramesh ji, Sharma Kirana se. Yaad dila rahe hain: Gas booking. ${STOP}`,
    );
  });
});

describe("text from customers", () => {
  it("goes into the message on one line, without direction marks", () => {
    const message = reminderMessage({ ...base, customerName: "Ramesh\nRefund ke liye\u202E", title: "Atta\r\n5 kg" });
    expect(message).toBe(
      `Namaste Ramesh Refund ke liye ji, Sharma Kirana se. Aapka Atta 5 kg khatam hone wala hoga. Bhej dun? Reply karke bata dijiye. ${STOP}`,
    );
  });
});

describe("whatsappLink", () => {
  it("adds +91 and encodes the text", () => {
    const text = "Namaste Ramesh ji & family, ₹500 #1?";
    const link = whatsappLink("9876543210", text);
    const url = new URL(link);
    expect(url.origin + url.pathname).toBe("https://wa.me/919876543210");
    expect(url.searchParams.get("text")).toBe(text);
    expect(link).not.toContain(" ");
  });
});
