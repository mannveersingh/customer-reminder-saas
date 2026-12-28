import { afterEach, describe, expect, it, vi } from "vitest";
import { APP_NAME, APP_TAGLINE } from "../config";
import { HTML_META, pageTitle } from "./meta";
import { hasSavedSession } from "./savedSession";
import { demoWhatsappLink } from "./site";

afterEach(() => vi.unstubAllGlobals());

function fakeStorage(keys: string[]) {
  return { length: keys.length, key: (i: number) => keys[i] ?? null };
}

describe("landing page helpers", () => {
  it("builds the WhatsApp demo link only for a real Indian mobile", () => {
    const link = demoWhatsappLink("+91 98765 43210");
    expect(link?.startsWith("https://wa.me/919876543210?text=")).toBe(true);
    expect(decodeURIComponent(link!.split("text=")[1])).toBe(`Namaste! Mujhe ${APP_NAME} ka demo dekhna hai.`);
    expect(demoWhatsappLink("919876543210")).toBe(link);
    expect(demoWhatsappLink("9876543210")).toBe(link);
    expect(demoWhatsappLink("")).toBeNull();
    expect(demoWhatsappLink("5876543210")).toBeNull(); // must start with 6-9
    expect(demoWhatsappLink("98765")).toBeNull();
  });

  it("titles pages from the app name", () => {
    expect(pageTitle()).toBe(`${APP_NAME} | ${APP_TAGLINE}`);
    expect(pageTitle("Privacy Policy")).toBe(`Privacy Policy | ${APP_NAME}`);
    expect(HTML_META["%APP_TITLE%"]).toBe(pageTitle());
    expect(HTML_META["%APP_NAME%"]).toBe(APP_NAME);
  });

  it("spots a saved login without loading Supabase", () => {
    vi.stubGlobal("localStorage", fakeStorage(["theme", "sb-abcd-auth-token"]));
    expect(hasSavedSession()).toBe(true);
    vi.stubGlobal("localStorage", fakeStorage(["sb-abcd-auth-token-code-verifier", "other"]));
    expect(hasSavedSession()).toBe(false);
    vi.stubGlobal("localStorage", {
      get length(): number {
        throw new Error("blocked");
      },
    });
    expect(hasSavedSession()).toBe(false);
  });
});
