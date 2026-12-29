import { describe, expect, it } from "vitest";
import { gatewayKeysSchema } from "./gateway";
import { formatHour, hoursText, inHours } from "./hours";
import { cropBox } from "./images";
import { isHidden, isIos } from "./install";
import { paymentBadge } from "./orders";
import { wrapText } from "./poster";
import { shopProfileSchema } from "./validation";

describe("opening hours", () => {
  const day = { opens_at: "09:00", closes_at: "21:30", weekly_off: 0 };
  const ist = (text: string) => new Date(`${text}:00+05:30`);
  it("reads well", () => {
    expect([formatHour("00:00"), formatHour("12:00"), formatHour("21:30:00")]).toEqual(["12 am", "12 pm", "9:30 pm"]);
    expect(hoursText(day)).toBe("9 am – 9:30 pm · Sunday band");
    expect(hoursText({ ...day, closes_at: null })).toBeNull();
  });
  it("knows open and closed in India time", () => {
    // 28 December 2026 is a Monday
    expect(inHours(day, ist("2026-12-28T09:00"))).toBe(true);
    expect(inHours(day, ist("2026-12-28T21:30"))).toBe(false);
    expect(inHours(day, ist("2026-12-27T12:00"))).toBe(false); // Sunday
    expect(inHours({ opens_at: null, closes_at: null, weekly_off: null })).toBe(true);
  });
  it("a night shift belongs to the day it started", () => {
    const night = { opens_at: "18:00", closes_at: "02:00", weekly_off: 0 };
    expect(inHours(night, ist("2026-12-27T01:00"))).toBe(true); // Saturday's shift
    expect(inHours(night, ist("2026-12-28T01:00"))).toBe(false); // Sunday's shift: off
    expect(inHours(night, ist("2026-12-28T12:00"))).toBe(false);
  });
});

describe("install banner", () => {
  it("stays away until its date", () => {
    expect(isHidden("2000", 1999)).toBe(true);
    expect(isHidden("2000", 2001)).toBe(false);
    expect([isHidden(null, 1), isHidden("rubbish", 1)]).toEqual([false, false]);
  });
  it("knows iPhones and new iPads from Macs", () => {
    expect(isIos("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", 5)).toBe(true);
    expect(isIos("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5)).toBe(true);
    expect(isIos("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0)).toBe(false);
    expect(isIos("Mozilla/5.0 (Linux; Android 15)", 5)).toBe(false);
  });
});

describe("shop profile", () => {
  const empty = { tagline: "", about: "", owner_name: "", pincode: "", instagram_url: "", facebook_url: "", youtube_url: "", x_url: "", maps_url: "", place: "", upi_id: "" };
  const profile = { ...empty, name: "Sharma Kirana", city: "Jaipur", whatsapp_number: "9000000001", theme: "blue", category: " Kirana ", address: "", opens_at: "09:00", closes_at: "21:00", weekly_off: "", list_in_search: true };
  it("accepts good details and needs both times", () => {
    expect(shopProfileSchema.parse(profile)).toMatchObject({ category: "Kirana", address: null, weekly_off: null });
    expect(shopProfileSchema.safeParse({ ...profile, closes_at: "" }).success).toBe(false);
    expect(shopProfileSchema.safeParse({ ...profile, closes_at: "09:00" }).success).toBe(false);
  });
  it("takes only real links, colours, PIN codes and map pins", () => {
    const ok = (change: object) => shopProfileSchema.safeParse({ ...profile, ...change }).success;
    expect(ok({ instagram_url: "@sharma", pincode: "302 001", place: "26.9, 75.8", maps_url: "https://maps.app.goo.gl/x1" })).toBe(true);
    expect(ok({ instagram_url: "javascript:alert(1)" })).toBe(false);
    expect(ok({ maps_url: "https://evil.example/maps" })).toBe(false);
    expect(ok({ theme: "black" })).toBe(false);
    expect(ok({ pincode: "012345" })).toBe(false);
    expect(ok({ place: "Jaipur" })).toBe(false);
  });
  it("cuts the middle out of a photo", () => {
    expect(cropBox(1000, 500, 1)).toEqual({ x: 250, y: 0, w: 500, h: 500 });
    expect(cropBox(500, 1000, 2)).toEqual({ x: 0, y: 375, w: 500, h: 250 });
  });
  it("breaks a long name on the poster between words", () => {
    expect(wrapText("Shri Balaji Kirana Store", 12, (t) => t.length)).toEqual(["Shri Balaji", "Kirana Store"]);
  });
});

describe("payments", () => {
  it("takes only things shaped like Razorpay keys", () => {
    expect(gatewayKeysSchema.safeParse({ key_id: " rzp_test_AbCdEf12345678 ", key_secret: "abcdefghijklmnopqrstuvwx" }).success).toBe(true);
    expect(gatewayKeysSchema.safeParse({ key_id: "sharma@upi", key_secret: "abcdefghijklmnopqrstuvwx" }).success).toBe(false);
    expect(gatewayKeysSchema.safeParse({ key_id: "rzp_test_AbCdEf12345678", key_secret: "" }).success).toBe(false);
  });
  it("shows an online payment apart from a hand-checked one", () => {
    const badge = (gateway_payment_id: string | null) => paymentBadge({ payment_status: "paid", payment_claim: "verified", gateway_payment_id }).text;
    expect(badge("pay_1")).toBe("Paid online");
    expect(badge(null)).not.toBe("Paid online");
  });
});
