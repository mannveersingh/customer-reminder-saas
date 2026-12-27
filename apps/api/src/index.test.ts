import { describe, expect, it } from "vitest";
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

  it("does not allow an unlisted origin", async () => {
    const res = await app.request("/health", { headers: { Origin: "https://evil.example" } }, env);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });
});
