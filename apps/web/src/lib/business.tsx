import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Role } from "./staff";
import { logProblem, problemOf } from "./errors";
import { supabase } from "./supabase";
import type { ThemeId } from "./themes";
import { must } from "./useLoad";
import type { SavedTemplates } from "./templates";

export type BusinessType = "shop" | "service" | "both";
export type Plan = "free" | "lite" | "pro";

export type Business = {
  id: string;
  name: string;
  slug: string;
  type: BusinessType;
  city: string | null;
  whatsapp_number: string | null;
  upi_id: string | null;
  is_open: boolean;
  plan: Plan;
  plan_expires_at: string | null;
  slug_changed_at: string | null;
  // Shop profile (0009_brand_product.sql)
  logo_path: string | null;
  cover_path: string | null;
  category: string | null;
  address: string | null;
  opens_at: string | null; // "09:00:00"
  closes_at: string | null;
  weekly_off: number | null; // 0 = Sunday
  list_in_search: boolean;
  message_templates: SavedTemplates;
  // The shop page as a website (0011_shop_insights.sql)
  tagline: string | null;
  about: string | null;
  owner_name: string | null;
  owner_photo_path: string | null;
  theme: ThemeId;
  instagram_url: string | null;
  facebook_url: string | null;
  youtube_url: string | null;
  x_url: string | null;
  maps_url: string | null;
  pincode: string | null;
  lat: number | null;
  lng: number | null;
  staff_can_edit_price: boolean; // 0010_staff_links.sql
  own_domain: string | null; // 0012_shop_domains.sql: set only while it works
};

// What a shop has before migrations 0009 to 0012 have been run in Supabase, and for new shops.
const DEFAULTS: Omit<Business, "id" | "name" | "slug" | "type" | "is_open" | "plan"> = {
  city: null, whatsapp_number: null, upi_id: null, plan_expires_at: null, slug_changed_at: null,
  logo_path: null, cover_path: null, category: null, address: null, opens_at: null, closes_at: null, weekly_off: null,
  list_in_search: true, message_templates: {},
  tagline: null, about: null, owner_name: null, owner_photo_path: null, theme: "green", instagram_url: null, facebook_url: null,
  youtube_url: null, x_url: null, maps_url: null, pincode: null, lat: null, lng: null, staff_can_edit_price: false, own_domain: null,
};

// Rows are read with "*", never with a list of columns: one column that the database doesn't have
// yet would fail the whole request, and with it the whole dashboard.
export function toBusiness(row: unknown): Business | null {
  return row ? ({ ...DEFAULTS, ...(row as object) } as Business) : null;
}

export function hasShop(type: BusinessType) {
  return type === "shop" || type === "both";
}

export function hasService(type: BusinessType) {
  return type === "service" || type === "both";
}

// Same numbers as enforce_plan_limit() in 0001_init.sql. Change both together.
// null = no limit. The database is the real check; this is for showing it early.
export { CUSTOMER_LIMITS } from "./limits";

// An expired paid plan gets free limits (data is never deleted).
export function effectivePlan(b: Pick<Business, "plan" | "plan_expires_at">): Plan {
  return b.plan_expires_at && new Date(b.plan_expires_at).getTime() < Date.now() ? "free" : b.plan;
}

export { publicLink, shopLink, unbranded } from "./shopLink";

// Columns an owner may change. The database refuses any other column (see the grants in 0001, 0009, 0010 and 0011).
type BusinessChanges = Partial<Omit<Business, "id" | "plan" | "plan_expires_at" | "slug_changed_at" | "own_domain">>;

// What is still missing for a good shop page and link preview.
export function profileGaps(b: Business): string[] {
  return [
    !b.cover_path && !b.logo_path && "photo",
    !b.category && "category",
    !b.address && "address",
    !b.opens_at && "timing",
    !b.whatsapp_number && "WhatsApp number",
  ].filter((gap): gap is string => Boolean(gap));
}

export async function updateBusiness(id: string, changes: BusinessChanges) {
  const { data, error } = await supabase
    .from("businesses")
    .update(changes)
    .eq("id", id)
    .select("*")
    .single();
  return { business: toBusiness(data), error };
}

// A shop this login may open: its own (at most one) or one where it works (0010).
export type Shop = { business_id: string; name: string; role: Role; active: boolean };

// The shops of this login. my_businesses() (0010) also knows the shops where it is staff. If that
// fails, the owner's own shop still opens: `problem` then says why staff logins are missing.
export async function loadShops(userId: string): Promise<{ shops: Shop[]; own: unknown; problem?: unknown }> {
  const listed = await supabase.rpc("my_businesses");
  if (!listed.error) return { shops: listed.data as Shop[], own: null };
  const kind = problemOf(listed.error);
  if (kind === "offline" || kind === "login") throw listed.error;
  logProblem("my_businesses", listed.error);
  // With owner_id, because an admin can read every business.
  const own = must(await supabase.from("businesses").select("*").eq("owner_id", userId).maybeSingle()) as { id: string; name: string } | null;
  // Without a shop of their own they may be staff somewhere: never send them to "make a shop",
  // unless the database has no staff logins yet.
  if (!own && kind !== "setup") throw listed.error;
  return { shops: own ? [{ business_id: own.id, name: own.name, role: "owner", active: true }] : [], own, problem: listed.error };
}

type BusinessState = {
  userId: string;
  status: "loading" | "error" | "ready";
  business: Business | null; // the shop that is open now; null = none yet (show onboarding)
  role: Role; // in that shop. The database checks it again on every request.
  shops: Shop[];
  problem: unknown; // why the shop did not open, or opened without its staff logins
  openShop: (id: string) => void;
  setBusiness: (business: Business) => void;
  reload: () => void;
};

const shopKey = (userId: string) => `shop-open:${userId}`;
function lastShop(userId: string) {
  try {
    return localStorage.getItem(shopKey(userId));
  } catch {
    return null;
  }
}
function rememberShop(userId: string, id: string) {
  try {
    localStorage.setItem(shopKey(userId), id);
  } catch {
    // the first shop opens next time
  }
}

const BusinessContext = createContext<BusinessState | null>(null);

export function BusinessProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [status, setStatus] = useState<BusinessState["status"]>("loading");
  const [business, setBusinessState] = useState<Business | null>(null);
  const [shops, setShops] = useState<Shop[]>([]);
  const [problem, setProblem] = useState<unknown>(undefined);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let ignore = false;
    async function load() {
      const { shops: list, own, problem } = await loadShops(userId);
      const usable = list.filter((s) => s.active);
      // The shop that was open last, else their own, else the first one they work in.
      const open = usable.find((s) => s.business_id === lastShop(userId)) ?? usable[0];
      const row = own ?? (open ? must(await supabase.from("businesses").select("*").eq("id", open.business_id).maybeSingle()) : null);
      return { list, row: toBusiness(row), problem };
    }
    load().then(
      ({ list, row, problem }) => {
        if (ignore) return;
        setShops(list);
        setBusinessState(row);
        setProblem(problem);
        setStatus("ready");
      },
      (error: unknown) => {
        if (ignore) return;
        logProblem("business", error);
        setProblem(error);
        setStatus("error");
      },
    );
    return () => {
      ignore = true;
    };
  }, [userId, attempt]);

  const setBusiness = useCallback((b: Business) => {
    setBusinessState(b);
    setStatus("ready");
  }, []);

  const reload = useCallback(() => {
    setStatus("loading");
    setAttempt((a) => a + 1);
  }, []);

  const openShop = useCallback(
    (id: string) => {
      rememberShop(userId, id);
      reload();
    },
    [userId, reload],
  );

  const role = shops.find((s) => s.business_id === business?.id)?.role ?? "staff";

  return (
    <BusinessContext.Provider value={{ userId, status, business, role, shops, problem, openShop, setBusiness, reload }}>
      {children}
    </BusinessContext.Provider>
  );
}

export function useBusiness() {
  const value = useContext(BusinessContext);
  if (!value) throw new Error("useBusiness must be used inside BusinessProvider");
  return value;
}

// For pages inside the dashboard, where the layout has already loaded the business.
export function useCurrentBusiness() {
  const { business, setBusiness, role } = useBusiness();
  if (!business) throw new Error("No business loaded");
  // manages: everything except the owner's settings. The staff role only has orders and stock.
  return { business, setBusiness, role, isOwner: role === "owner", manages: role !== "staff" };
}
