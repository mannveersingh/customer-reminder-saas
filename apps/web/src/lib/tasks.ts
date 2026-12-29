import { openDues, type DueItem } from "./dues";
import { ORDER_COLUMNS, listClaimedPayments, type Order } from "./orders";
import { supabase } from "./supabase";
import { must } from "./useLoad";

// "Aaj ka kaam": everything that waits for the shop today, one list, most urgent first.
// old_udhaar() and lapsed_customers() are in 0011_shop_insights.sql. Both leave out customers who
// said STOP and those who got a reminder lately.
export type OldUdhaar = { customer_id: string; name: string; phone: string; balance_paise: number; old_paise: number; since: string };
export type Lapsed = { customer_id: string; name: string; phone: string; last_on: string; orders: number };

export type Task =
  | { type: "payment"; key: string; order: Order }
  | { type: "order"; key: string; order: Order }
  | { type: "due"; key: string; due: DueItem }
  | { type: "udhaar"; key: string; row: OldUdhaar }
  | { type: "back"; key: string; row: Lapsed };

export type TaskData = { claims: Order[]; orders: Order[]; dues: DueItem[]; udhaar: OldUdhaar[]; lapsed: Lapsed[] };

// Money and orders first: a customer is waiting. Then reminders (late ones first), old udhaar,
// and customers who have not come for a while.
export function buildTasks({ claims, orders, dues, udhaar, lapsed }: TaskData, today: string): Task[] {
  // Already sent, or moved to another day: done for today.
  const open = dues.filter((d) => d.status !== "sent" && d.due_date <= today).sort((a, b) => a.due_date.localeCompare(b.due_date));
  // One reminder a day is enough for one person.
  const asked = new Set([...open.map((d) => d.customer.id), ...udhaar.map((u) => u.customer_id)]);
  return [
    ...claims.map((order): Task => ({ type: "payment", key: `p${order.id}`, order })),
    ...orders.map((order): Task => ({ type: "order", key: `o${order.id}`, order })),
    ...open.map((due): Task => ({ type: "due", key: `d${due.id}`, due })),
    ...udhaar.map((row): Task => ({ type: "udhaar", key: `u${row.customer_id}`, row })),
    ...lapsed.filter((l) => !asked.has(l.customer_id)).map((row): Task => ({ type: "back", key: `b${row.customer_id}`, row })),
  ];
}

// Longest waiting first.
async function newOrders(businessId: string) {
  return must(
    await supabase.from("orders").select(ORDER_COLUMNS).eq("business_id", businessId).eq("status", "new").order("created_at").limit(50),
  ) as unknown as Order[];
}

// The staff role only has orders; the database gives it nothing else.
export async function loadTasks(businessId: string, today: string, opts: { shop: boolean; manages: boolean }): Promise<TaskData> {
  const { shop, manages } = opts;
  const [claims, orders, dues, udhaar, lapsed] = await Promise.all([
    shop && manages ? listClaimedPayments(businessId) : [],
    shop ? newOrders(businessId) : [],
    manages ? openDues(businessId, { until: today }) : [],
    manages ? supabase.rpc("old_udhaar", { p_business_id: businessId }).then(must) : [],
    shop && manages ? supabase.rpc("lapsed_customers", { p_business_id: businessId }).then(must) : [],
  ]);
  return { claims, orders, dues, udhaar: udhaar as OldUdhaar[], lapsed: lapsed as Lapsed[] };
}

// Written down as a finished reminder, so the customer isn't asked again too soon and it shows on
// their page. sent = false: "not now", also remembered.
export async function noteReminder(businessId: string, today: string, task: Extract<Task, { type: "udhaar" | "back" }>, sent: boolean) {
  const { error } = await supabase.from("due_items").insert({
    business_id: businessId,
    customer_id: task.row.customer_id,
    due_date: today,
    ...(task.type === "udhaar" ? { kind: "payment", title: "Udhaar", amount_paise: task.row.balance_paise } : { kind: "custom", title: "Wapas bulao" }),
    ...(sent ? { status: "done", sent_at: new Date().toISOString() } : { status: "dismissed" }),
  });
  return error;
}
