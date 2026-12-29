// Shops on their own domain: which link customers get, and the security check in a frame.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { framedTurnstile } from "./framedCheck";
import { shopLink, unbranded } from "./shopLink";

afterEach(() => vi.unstubAllGlobals());

describe("the link for customers", () => {
  beforeEach(() => vi.stubGlobal("window", { location: { origin: "https://linkifykart.com" } }));
  const soon = new Date(Date.now() + 60_000).toISOString();
  const before = new Date(Date.now() - 60_000).toISOString();
  it.each([
    [{ own_domain: "www.a.com", plan: "pro", plan_expires_at: soon }, "https://www.a.com", true],
    [{ own_domain: "www.a.com", plan: "pro", plan_expires_at: null }, "https://www.a.com", true],
    [{ own_domain: "www.a.com", plan: "pro", plan_expires_at: before }, "https://linkifykart.com/s/a-shop", false],
    [{ own_domain: "www.a.com", plan: "lite", plan_expires_at: soon }, "https://linkifykart.com/s/a-shop", false],
    [{ own_domain: null, plan: "pro", plan_expires_at: soon }, "https://linkifykart.com/s/a-shop", true],
    [{}, "https://linkifykart.com/s/a-shop", false],
  ] as const)("%o", (b, link, pro) => {
    expect(shopLink({ slug: "a-shop", ...b })).toBe(link);
    expect(unbranded(b)).toBe(pro);
  });
});

describe("security check in a frame", () => {
  let listen: (e: unknown) => void;
  const inside = { postMessage: vi.fn() };
  const frame = { contentWindow: inside, src: "", remove: vi.fn() };
  beforeEach(() => {
    inside.postMessage.mockClear();
    vi.stubGlobal("window", { addEventListener: (_: string, l: typeof listen) => (listen = l), removeEventListener: vi.fn() });
    vi.stubGlobal("document", { createElement: () => frame });
  });
  const from = (data: unknown, origin = "https://linkifykart.com", source: unknown = inside) => listen({ data, origin, source });

  it("passes on results of our own frame only", () => {
    const options = { callback: vi.fn(), "error-callback": vi.fn(), sitekey: "k" };
    const box = { append: vi.fn() } as unknown as HTMLElement;
    framedTurnstile("www.a.com").render(box, options);
    expect(frame.src).toBe("https://linkifykart.com/security-check?for=www.a.com");
    from({ shopCheck: "token", value: "fake" }, "https://evil.example");
    from({ shopCheck: "token", value: "fake" }, "https://linkifykart.com", {});
    for (const odd of [null, "x", { shopCheck: "constructor" }, { shopCheck: "sitekey" }]) from(odd);
    expect(options.callback).not.toHaveBeenCalled();
    from({ shopCheck: "token", value: "t1" });
    expect(options.callback).toHaveBeenCalledWith("t1");
    from({ shopCheck: "error", value: "300010" });
    expect(options["error-callback"]).toHaveBeenCalledWith("300010");
  });

  it("another try: loads the frame again if it never started, else resets the check in it", () => {
    const api = framedTurnstile("www.a.com");
    const id = api.render({ append: vi.fn() } as unknown as HTMLElement, {});
    frame.src = "stuck";
    api.reset(id);
    expect(frame.src).toContain("/security-check?for=");
    from({ shopCheck: "ready" });
    api.reset(id);
    expect(inside.postMessage).toHaveBeenCalledWith("shopCheck:reset", "https://linkifykart.com");
  });
});
