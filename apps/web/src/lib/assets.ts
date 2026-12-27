import { addDays } from "./dates";
import { supabase } from "./supabase";
import { must } from "./useLoad";

// A customer's machine (the "assets" table).
export type Asset = {
  id: string;
  customer_id: string;
  type: string;
  brand: string | null;
  model: string | null;
  installed_on: string | null;
  last_service_on: string | null;
  service_interval_days: number | null;
  amc_expires_on: string | null;
};

export const ASSET_COLUMNS =
  "id, customer_id, type, brand, model, installed_on, last_service_on, service_interval_days, amc_expires_on";

export const ASSET_TYPES = ["AC", "RO", "Fridge", "Washing Machine", "CCTV", "Pest Control", "Other"];

// Same number as sync_asset_dues() in 0005_service.sql: the AMC reminder comes this many days early.
export const AMC_REMINDER_DAYS = 15;

// The AMC page shows AMCs ending within this many days.
export const AMC_WINDOW_DAYS = 60;

// "Voltas AC", or just "AC". Same as the title the database gives the machine's reminders.
export function assetLabel(a: { type: string; brand: string | null }) {
  const brand = a.brand?.trim();
  return brand ? `${brand} ${a.type}` : a.type;
}

// The first service reminder for a new machine, the way the database works it out.
export function firstServiceDue(
  a: Pick<Asset, "last_service_on" | "installed_on" | "service_interval_days">,
  today: string,
): string | null {
  if (!a.service_interval_days) return null;
  return addDays(a.last_service_on ?? a.installed_on ?? today, a.service_interval_days);
}

export function amcReminderDay(amcExpiresOn: string | null) {
  return amcExpiresOn ? addDays(amcExpiresOn, -AMC_REMINDER_DAYS) : null;
}

export async function customerAssets(businessId: string, customerId: string) {
  const result = await supabase
    .from("assets")
    .select(ASSET_COLUMNS)
    .eq("business_id", businessId)
    .eq("customer_id", customerId)
    .order("created_at");
  return must(result) as Asset[];
}

export async function getAsset(businessId: string, id: string) {
  const result = await supabase.from("assets").select(ASSET_COLUMNS).eq("business_id", businessId).eq("id", id).maybeSingle();
  return must(result) as Asset | null;
}

export type AmcAsset = Asset & { customer: { id: string; name: string; phone: string; opt_out_reminders: boolean } };

// Machines whose AMC ends between today and AMC_WINDOW_DAYS from now, soonest first.
export async function amcEnding(businessId: string, today: string) {
  const result = await supabase
    .from("assets")
    .select(`${ASSET_COLUMNS}, customer:customers(id, name, phone, opt_out_reminders)`)
    .eq("business_id", businessId)
    .gte("amc_expires_on", today)
    .lte("amc_expires_on", addDays(today, AMC_WINDOW_DAYS))
    .order("amc_expires_on")
    .limit(500);
  return must(result) as unknown as AmcAsset[];
}
