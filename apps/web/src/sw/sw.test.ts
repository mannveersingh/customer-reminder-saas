// What the service worker keeps on the phone, and what it must never touch.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const source = readFileSync(new URL("./sw.js", import.meta.url), "utf8").replace("__VERSION__", "v2").replace('["__FILES__"]', '["/assets/app-1.js"]');
const origin = "https://linkifykart.com";
type Listener = (event: any) => void;
let on: Record<string, Listener>;
let kept: Map<string, Response>;
let deleted: string[];
let stored: string[];
const network = vi.fn(async (_request: Request): Promise<Response> => new Response("new"));
const skipWaiting = vi.fn();

beforeEach(() => {
  on = {};
  kept = new Map();
  deleted = [];
  stored = [];
  network.mockReset().mockImplementation(async () => new Response("new"));
  skipWaiting.mockReset();
  const key = (r: Request | string) => (typeof r === "string" ? r : new URL(r.url).pathname);
  const caches = {
    open: async () => ({ addAll: async (list: { url: string }[]) => void stored.push(...list.map((r) => r.url)), put: async (r: Request, res: Response) => void kept.set(key(r), res) }),
    match: async (r: Request | string) => kept.get(key(r))?.clone(),
    keys: async () => ["app-v1", "app-v2", "other"],
    delete: async (name: string) => deleted.push(name),
  };
  const self = { addEventListener: (name: string, l: Listener) => void (on[name] = l), location: { origin }, skipWaiting, clients: { claim: async () => {} } };
  new Function("self", "caches", "fetch", "Request", source)(self, caches, network, function (this: { url: string }, url: string) { this.url = url; });
});

// The answer of the service worker, or undefined when it leaves the request to the browser.
function request(url: string, init: { mode?: string; method?: string } = {}): Promise<Response> | undefined {
  let answer: Promise<Response> | undefined;
  on.fetch({ request: { url: new URL(url, origin).href, method: init.method ?? "GET", mode: init.mode ?? "cors" }, respondWith: (r: Promise<Response>) => (answer = r) });
  return answer;
}

describe("service worker", () => {
  it("never touches the API, the database, photos or forms", () => {
    for (const url of ["https://api.example/public/orders", "https://db.example/rest/v1/orders", "https://db.example/auth/v1/token", "https://checkout.razorpay.com/v1/checkout.js", "/manifest.webmanifest"]) {
      expect(request(url)).toBeUndefined();
    }
    expect(request("/assets/app-1.js", { method: "POST" })).toBeUndefined();
  });

  it("never touches login, shop, bill or admin pages", () => {
    for (const url of ["/", "/login", "/signup", "/reset-password", "/s/sharma-kirana", "/bill/x", "/admin", "/onboarding", "/dashboardx"]) {
      expect(request(url, { mode: "navigate" })).toBeUndefined();
    }
  });

  it("opens the dashboard from the network, never keeps it, and has a page for offline", async () => {
    kept.set("/", new Response("empty app page"));
    expect(await (await request("/dashboard/orders", { mode: "navigate" }))!.text()).toBe("new");
    expect([...kept.keys()]).toEqual(["/"]);
    network.mockRejectedValue(new TypeError("offline"));
    expect(await (await request("/dashboard", { mode: "navigate" }))!.text()).toBe("empty app page");
  });

  it("keeps program files, but not an HTML page sent in their place", async () => {
    await request("/assets/late-2.js");
    await vi.waitFor(() => expect(kept.has("/assets/late-2.js")).toBe(true));
    await request("/assets/late-2.js");
    expect(network).toHaveBeenCalledTimes(1);
    network.mockResolvedValue(new Response("<html>", { headers: { "Content-Type": "text/html" } }));
    await request("/assets/gone-3.js");
    expect(kept.has("/assets/gone-3.js")).toBe(false);
  });

  it("deletes only its own old files, and updates only when asked", async () => {
    let done: Promise<unknown> = Promise.resolve();
    on.activate({ waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
    expect(deleted).toEqual(["app-v1"]);
    on.install({ waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
    expect(stored).toEqual(["/", "/assets/app-1.js"]);
    expect(skipWaiting).not.toHaveBeenCalled();
    on.message({ data: "SKIP_WAITING" });
    expect(skipWaiting).toHaveBeenCalledOnce();
  });
});
