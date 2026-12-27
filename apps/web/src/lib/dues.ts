import { supabase } from "./supabase";
import { must } from "./useLoad";
import type { DueKind } from "./reminders";

export type DueStatus = "pending" | "sent" | "done" | "snoozed" | "dismissed";

export type DueItem = {
  id: string;
  kind: DueKind;
  title: string;
  due_date: string;
  status: DueStatus;
  sent_at: string | null;
  amount_paise: number | null;
  customer: { id: string; name: string; phone: string; opt_out_reminders: boolean };
  // Set for service and AMC reminders that a machine created.
  asset: { id: string; amc_expires_on: string | null } | null;
};

export const DUE_COLUMNS =
  "id, kind, title, due_date, status, sent_at, amount_paise, " +
  "customer:customers(id, name, phone, opt_out_reminders), asset:assets(id, amc_expires_on)";

// Still to be handled. Done and dismissed items drop off the lists.
export const OPEN_STATUSES: DueStatus[] = ["pending", "sent", "snoozed"];

export function isOpen(due: DueItem) {
  return OPEN_STATUSES.includes(due.status);
}

// Open items, earliest first. `until` limits to items due on or before that day.
export async function openDues(
  businessId: string,
  opts: { until?: string; customerId?: string; kind?: DueKind } = {},
) {
  let query = supabase
    .from("due_items")
    .select(DUE_COLUMNS)
    .eq("business_id", businessId)
    .in("status", OPEN_STATUSES)
    .order("due_date")
    .order("created_at")
    .limit(500);
  if (opts.until) query = query.lte("due_date", opts.until);
  if (opts.customerId) query = query.eq("customer_id", opts.customerId);
  if (opts.kind) query = query.eq("kind", opts.kind);
  return must(await query) as unknown as DueItem[];
}

// The list after one item changed: done/dismissed items leave, snoozed ones move to their new date.
export function applyDueChange(list: DueItem[], saved: DueItem): DueItem[] {
  const rest = list.filter((d) => d.id !== saved.id);
  return isOpen(saved) ? [...rest, saved].sort((a, b) => a.due_date.localeCompare(b.due_date)) : rest;
}

export type DueChanges = Partial<Pick<DueItem, "status" | "due_date">>;

// When status becomes "sent", the database stamps sent_at with the server time.
export async function updateDue(businessId: string, id: string, changes: DueChanges) {
  const { data, error } = await supabase
    .from("due_items")
    .update(changes)
    .eq("business_id", businessId)
    .eq("id", id)
    .select(DUE_COLUMNS)
    .single();
  return { due: data as unknown as DueItem | null, error };
}
