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
  asset: { id: string; amc_expires_on: string | null; last_service_on: string | null } | null;
  last_on?: string | null; // reorder: when the customer last bought it
};

export const DUE_COLUMNS =
  "id, kind, title, due_date, status, sent_at, amount_paise, " +
  "customer:customers!inner(id, name, phone, opt_out_reminders), asset:assets(id, amc_expires_on, last_service_on)";

// Still to be handled. Done and dismissed items drop off the lists.
export const OPEN_STATUSES: DueStatus[] = ["pending", "sent", "snoozed"];

export function isOpen(due: DueItem) {
  return OPEN_STATUSES.includes(due.status);
}

// Open items, earliest first. `until` limits to items due on or before that day.
// Customers who said STOP are never in these lists; only their own page still shows theirs.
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
  else query = query.eq("customer.opt_out_reminders", false);
  if (opts.kind) query = query.eq("kind", opts.kind);
  return withLastBought(must(await query) as unknown as DueItem[]);
}

// Adds the last purchase date, for the message. Without it the message still reads well, so a
// failure here is no error.
async function withLastBought(dues: DueItem[]): Promise<DueItem[]> {
  const ids = dues.filter((d) => d.kind === "reorder").map((d) => d.id);
  if (ids.length === 0) return dues;
  const { data } = await supabase.rpc("due_last_bought", { p_due_ids: ids });
  const last = new Map(((data ?? []) as { due_id: string; last_on: string }[]).map((r) => [r.due_id, r.last_on]));
  return dues.map((d) => ({ ...d, last_on: last.get(d.id) ?? null }));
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
