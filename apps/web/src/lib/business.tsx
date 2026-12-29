import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { supabase } from "./supabase";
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
};

export const BUSINESS_COLUMNS =
  "id, name, slug, type, city, whatsapp_number, upi_id, is_open, plan, plan_expires_at, slug_changed_at, " +
  "logo_path, cover_path, category, address, opens_at, closes_at, weekly_off, list_in_search, message_templates";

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

export function publicLink(slug: string) {
  return `${window.location.origin}/s/${slug}`;
}

// Columns an owner may change. The database refuses any other column (see the grants in 0001 and 0009).
type BusinessChanges = Partial<Omit<Business, "id" | "plan" | "plan_expires_at" | "slug_changed_at">>;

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
    .select(BUSINESS_COLUMNS)
    .single();
  return { business: data as unknown as Business | null, error };
}

type BusinessState = {
  userId: string;
  status: "loading" | "error" | "ready";
  business: Business | null; // null = not created yet (show onboarding)
  setBusiness: (business: Business) => void;
  reload: () => void;
};

const BusinessContext = createContext<BusinessState | null>(null);

export function BusinessProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [status, setStatus] = useState<BusinessState["status"]>("loading");
  const [business, setBusinessState] = useState<Business | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let ignore = false;
    // Filter by owner: an admin can read every business, so RLS alone is not enough here.
    // The oldest business is "the" business for now.
    supabase
      .from("businesses")
      .select(BUSINESS_COLUMNS)
      .eq("owner_id", userId)
      .order("created_at")
      .limit(1)
      .maybeSingle()
      .then(({ data, error }) => {
        if (ignore) return;
        if (error) {
          console.error("Could not load business", error);
          setStatus("error");
          return;
        }
        setBusinessState(data as unknown as Business | null);
        setStatus("ready");
      });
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

  return (
    <BusinessContext.Provider value={{ userId, status, business, setBusiness, reload }}>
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
  const { business, setBusiness } = useBusiness();
  if (!business) throw new Error("No business loaded");
  return { business, setBusiness };
}
