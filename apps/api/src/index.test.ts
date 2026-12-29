import { describe, expect, it, vi } from "vitest";
import app from "./index";

const env = { ALLOWED_ORIGINS: "http://localhost:5173" };

describe("api", () => {
  it("GET /health returns ok", async () => {
    const res = await app.request("/health", {}, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
  });

  it("allows a listed origin", async () => {
    const res = await app.request("/health", { headers: { Origin: "http://localhost:5173" } }, env);
    expect(res.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
  });

  it("allows only what the shop page uses in a preflight", async () => {
    const res = await app.request(
      "/public/orders",
      { method: "OPTIONS", headers: { Origin: "http://localhost:5173", "Access-Control-Request-Method": "POST" } },
      env,
    );
    expect(res.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
    expect(res.headers.get("access-control-allow-methods")).toBe("GET,POST,OPTIONS");
    expect(res.headers.get("access-control-allow-headers")).toBe("Content-Type");
    expect(res.headers.get("access-control-allow-credentials")).toBeNull();
  });

  describe("the live site, https://customer-reminder-saas.pages.dev", () => {
    const SITE = "https://customer-reminder-saas.pages.dev";
    const preflight = (allowedOrigins: string, origin = SITE) =>
      app.request(
        "/public/orders",
        {
          method: "OPTIONS",
          headers: { Origin: origin, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type" },
        },
        { ALLOWED_ORIGINS: allowedOrigins },
      );

    it.each([
      SITE,
      `${SITE}/`,
      " Customer-Reminder-SaaS.pages.dev ",
      `"${SITE}"`,
      `http://localhost:5173, ${SITE}`,
    ])("is allowed when ALLOWED_ORIGINS is %j", async (setting) => {
      const res = await preflight(setting);
      expect(res.status).toBe(204);
      expect(res.headers.get("access-control-allow-origin")).toBe(SITE);
      expect(res.headers.get("access-control-allow-methods")).toBe("GET,POST,OPTIONS");
      expect(res.headers.get("access-control-allow-headers")).toBe("Content-Type");
    });

    it.each([
      ["ALLOWED_ORIGINS is empty", "", SITE],
      ["the site is http", SITE, "http://customer-reminder-saas.pages.dev"],
      ["the site only starts the same", SITE, "https://customer-reminder-saas.pages.dev.evil.example"],
      ["the setting is a wildcard", "*", SITE],
      ["the setting is a wildcard domain", "https://*.pages.dev", SITE],
    ])("is refused when %s, and the Worker log says why", async (_what, setting, origin) => {
      const lines: string[] = [];
      const spy = vi.spyOn(console, "log").mockImplementation((line: string) => void lines.push(line));
      const res = await preflight(setting, origin);
      spy.mockRestore();
      expect(res.headers.get("access-control-allow-origin")).toBeNull();
      expect(lines.map((l) => JSON.parse(l))).toContainEqual({
        event: "cors_refused",
        origin,
        allowed: setting === "" ? 0 : 1,
      });
    });
  });

  it("does not allow an unlisted origin", async () => {
    const res = await app.request("/health", { headers: { Origin: "https://evil.example" } }, env);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });
});
