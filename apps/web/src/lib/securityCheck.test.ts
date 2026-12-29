import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CheckNotice } from "../components/Turnstile";
import { createSecurityCheck, FIRST_TRY_MS, RETRY_MS } from "./securityCheck";
import type { TurnstileApi } from "./turnstileScript";

type Options = Record<string, (value?: unknown) => unknown>;
let o: Options;
let api: TurnstileApi;
let back: () => void;
const box = { className: "" };
const flush = () => vi.advanceTimersByTimeAsync(0);
const make = (load: (again: boolean) => Promise<TurnstileApi> = async () => api) =>
  createSecurityCheck({ sitekey: "k", load, makeBox: () => box as HTMLElement, onVisible: (b) => (back = b) });

beforeEach(() => {
  vi.useFakeTimers();
  api = { render: vi.fn((_box: HTMLElement, options: Record<string, unknown>) => ((o = options as Options), "w1")), reset: vi.fn(), remove: vi.fn() };
});
afterEach(() => vi.useRealTimers());

describe("security check", () => {
  it("started early: the token is ready before the form opens, with one widget", async () => {
    const check = make();
    check.start();
    check.start();
    await flush();
    o.callback("t1");
    check.open(() => {});
    expect(await check.take()).toBe("t1");
    expect(api.render).toHaveBeenCalledTimes(1);
    expect(api.reset).not.toHaveBeenCalled();
  });

  it("a token is handed out once; the next request waits for a new one", async () => {
    const check = make();
    check.start();
    await flush();
    o.callback("t1");
    const [a, b] = [check.take(), check.take()];
    expect(await a).toBe("t1");
    await flush();
    expect(api.reset).toHaveBeenCalledTimes(1);
    o.callback("t2");
    expect(await b).toBe("t2");
  });

  it("stuck: one silent retry after 15 seconds, then failed, and no token is given out", async () => {
    const check = make();
    const taken = check.take();
    await vi.advanceTimersByTimeAsync(FIRST_TRY_MS + 500);
    expect(check.state().status).toBe("checking");
    expect(api.reset).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(check.state()).toMatchObject({ status: "failed", code: "timeout" });
    expect(await taken).toBeNull();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(api.reset).toHaveBeenCalledTimes(1); // no endless loop
  });

  it("a slow second try that still finishes clears the message", async () => {
    const check = make();
    check.start();
    await vi.advanceTimersByTimeAsync(FIRST_TRY_MS + 500 + RETRY_MS);
    expect(check.state().status).toBe("failed");
    o.callback("late");
    expect(check.state()).toMatchObject({ status: "ready", told: true }); // so the visitor knows to send again
    expect(await check.take()).toBe("late");
    expect(check.state().told).toBe(false);
  });

  it("error 300010: retries once by itself; sending again after that starts over", async () => {
    const check = make();
    check.start();
    await flush();
    o["error-callback"]("300010");
    o["error-callback"]("300010"); // the same try reports twice: that must not use up the retry
    await vi.advanceTimersByTimeAsync(500);
    expect(api.reset).toHaveBeenCalledTimes(1);
    o["error-callback"]("300010");
    expect(check.state()).toMatchObject({ status: "failed", code: "300010" });
    const taken = check.take();
    o.callback("t2");
    expect(await taken).toBe("t2");
  });

  it("script fails or hangs: asks for it again, and never makes two widgets", async () => {
    const calls: boolean[] = [];
    let late!: (a: TurnstileApi) => void;
    const check = make((again) => (calls.push(again), again ? Promise.resolve(api) : new Promise((r) => (late = r))));
    check.start();
    await vi.advanceTimersByTimeAsync(FIRST_TRY_MS + 500);
    late(api);
    await flush();
    expect(calls).toEqual([false, true]);
    expect(api.render).toHaveBeenCalledTimes(1);

    const broken = make(() => Promise.reject(new Error("blocked")));
    broken.start();
    await vi.advanceTimersByTimeAsync(600);
    expect(broken.state()).toMatchObject({ status: "failed", code: "script" });
  });

  it("an expired token is replaced silently while a form is open, and not otherwise", async () => {
    const check = make();
    check.start();
    await flush();
    o.callback("t1");
    o["expired-callback"]();
    expect(check.state().status).toBe("idle");
    const close = check.open(() => {});
    o.callback("t2");
    o["expired-callback"]();
    expect(check.state().status).toBe("checking");
    o.callback("t3");
    expect(await check.take()).toBe("t3");
    close();
  });

  it("never gives out an old token after the phone slept", async () => {
    const check = make();
    check.open(() => {});
    await flush();
    o.callback("old");
    vi.setSystemTime(Date.now() + 280_000); // no timers ran
    back();
    expect(check.state().status).toBe("checking");
    const taken = check.take();
    o.callback("new");
    expect(await taken).toBe("new");
  });

  it("the box shows only when Cloudflare asks for a tap, and then there is no time limit", async () => {
    const check = make();
    check.open(() => {});
    await flush();
    expect(box.className).toContain("opacity-0");
    o["before-interactive-callback"]();
    expect(box.className).not.toContain("opacity-0");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(check.state()).toMatchObject({ status: "checking", interactive: true });
  });
});

describe("what the visitor sees", () => {
  const html = (state: Parameters<typeof CheckNotice>[0]["state"]) => renderToStaticMarkup(createElement(CheckNotice, { state, onRetry: () => {} }));
  it("nothing while checking, one message with a retry button after a failure", () => {
    expect(html({ status: "checking", interactive: false, told: false })).toBe("");
    const failed = html({ status: "failed", code: "300010", interactive: false, told: true });
    expect(failed.match(/<button/g)).toHaveLength(1);
    expect(failed).toContain("Code 300010");
    expect(failed).not.toMatch(/tick|wa\.me/);
    const withWhatsapp = renderToStaticMarkup(createElement(CheckNotice, { state: { status: "failed", interactive: false, told: true }, onRetry: () => {}, whatsapp: "https://wa.me/919000000001?text=x" }));
    expect(withWhatsapp).toContain('href="https://wa.me/919000000001?text=x"');
    expect(html({ status: "checking", interactive: false, told: true })).toContain("ho raha hai");
    expect(html({ status: "ready", interactive: false, told: true })).toContain("ho gaya");
  });
});
