import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const own = vi.fn();
vi.mock("./supabase", () => ({ supabase: { rpc: (name: string) => rpc(name), from: () => ({ select: () => ({ eq: () => ({ maybeSingle: own }) }) }) } }));
const { loadShops, toBusiness } = await import("./business");
const { loadParts } = await import("./useLoad");

const shop = { id: "s1", name: "Demo", slug: "demo", type: "shop", is_open: true, plan: "free" };
const missing = { code: "PGRST202", message: "Could not find the function public.my_businesses" };
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("navigator", { onLine: true });
});

describe("opening the dashboard", () => {
  it("normally: the list from the database", async () => {
    rpc.mockResolvedValue({ data: [{ business_id: "s1", name: "Demo", role: "manager", active: true }], error: null });
    expect(await loadShops("u")).toMatchObject({ shops: [{ role: "manager" }], own: null });
  });

  it("migration 0010 not run: the owner's own shop still opens", async () => {
    rpc.mockResolvedValue({ data: null, error: missing });
    own.mockResolvedValue({ data: shop, error: null });
    expect(await loadShops("u")).toMatchObject({ shops: [{ business_id: "s1", role: "owner", active: true }], problem: missing });
    expect(toBusiness(shop)).toMatchObject({ theme: "green", message_templates: {}, list_in_search: true, staff_can_edit_price: false });
  });

  it("migration 0010 not run and no shop: onboarding, as before", async () => {
    rpc.mockResolvedValue({ data: null, error: missing });
    own.mockResolvedValue({ data: null, error: null });
    expect((await loadShops("u")).shops).toEqual([]);
  });

  it("staff list broken for another reason: staff are not sent to onboarding", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "57014", message: "timeout" } });
    own.mockResolvedValue({ data: null, error: null });
    await expect(loadShops("u")).rejects.toMatchObject({ code: "57014" });
    own.mockResolvedValue({ data: shop, error: null });
    expect((await loadShops("u")).shops).toHaveLength(1);
  });

  it("one broken part does not take the others with it, and no data is logged", async () => {
    const { data, failed } = await loadParts<{ a: number; b: number }>({ a: 1, b: Promise.reject({ code: "23505", message: "Key (phone)=(9876543210)" }) });
    expect(data).toEqual({ a: 1 });
    expect(failed.map((f) => f.part)).toEqual(["b"]);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("9876543210");
  });
});
