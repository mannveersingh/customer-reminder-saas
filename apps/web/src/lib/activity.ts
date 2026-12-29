import { formatPaise } from "./money";
import type { LogEntry } from "./staff";

const STATUS: Record<string, string> = { new: "New", confirmed: "Confirmed", delivered: "Delivered", cancelled: "Cancelled", pending: "Unpaid", partial: "Part paid", paid: "Paid", verified: "verify", rejected: "reject" };
const ROLE: Record<string, string> = { manager: "Manager", staff: "Staff" };
const text = (v: unknown) => (v === undefined || v === null ? "" : String(v));
const rupees = (v: unknown) => (typeof v === "number" ? formatPaise(v) : "");

// One line of the log in simple words, without who did it.
export function activityText({ action, details: d }: Pick<LogEntry, "action" | "details">): string {
  const name = text(d.name);
  const code = `#${text(d.code)}`;
  const state = (v: unknown) => STATUS[text(v)] ?? text(v);
  switch (action) {
    case "price_changed": return `${name}: rate ${rupees(d.old)} se ${rupees(d.new)} kiya`;
    case "stock_changed": return `${name}: ${d.new ? "stock mein hai" : "stock khatam"} kiya`;
    case "product_added": return `Product joda: ${name} (${rupees(d.new)})`;
    case "product_changed": return `Product badla: ${name}`;
    case "product_deleted": return `Product hataya: ${name}`;
    case "order_status": return `Order ${code}: ${state(d.old)} se ${state(d.new)}`;
    case "payment_checked": return `Order ${code}: UPI payment ${state(d.new)} kiya (${rupees(d.amount)})`;
    case "order_payment_status": return `Order ${code}: payment ${state(d.old)} se ${state(d.new)}`;
    case "payment_added": return `Payment likha: ${rupees(d.amount)}`;
    case "payment_changed": return `Payment badla: ${rupees(d.amount)}`;
    case "payment_deleted": return `Payment hataya: ${rupees(d.amount)}`;
    case "customer_added": return Number(d.count) > 1 ? `${text(d.count)} customers jode` : `Customer joda: ${name}`;
    case "customer_changed": return `Customer badla: ${name}`;
    case "customer_deleted": return `Customer hataya: ${name}`;
    case "machine_added": return `Machine jodi: ${name}`;
    case "machine_changed": return `Machine badli: ${name}`;
    case "machine_deleted": return `Machine hatayi: ${name}`;
    case "job_added": return `Job joda: ${name}`;
    case "job_done": return `Job poora kiya: ${name}`;
    case "job_cancelled": return `Job cancel kiya: ${name}`;
    case "job_changed":
    case "job_pending": return `Job badla: ${name}`;
    case "job_deleted": return `Job hataya: ${name}`;
    case "reminder_added": return `Reminder joda: ${name}`;
    case "reminder_sent": return `Reminder bheja: ${name}`;
    case "reminder_done": return `Reminder poora: ${name}`;
    case "reminder_snoozed": return `Reminder aage badhaya: ${name}`;
    case "reminder_dismissed":
    case "reminder_deleted": return `Reminder hataya: ${name}`;
    case "link_changed": return `Dukaan ka link: ${text(d.old)} se ${text(d.new)}`;
    case "link_change_allowed": return "Link dobara badalne ki permission mili";
    case "upi_changed": return `UPI ID badli: ${text(d.old) || "nahi thi"} se ${text(d.new) || "hata di"}`;
    case "staff_price_setting": return d.new ? "Staff ko rate badalne ki permission di" : "Staff se rate badalne ki permission hatayi";
    case "staff_invited": return `Invite bheja: ${name} (${ROLE[text(d.new)] ?? ""})`;
    case "staff_joined": return `Dukaan mein juda: ${name} (${ROLE[text(d.new)] ?? ""})`;
    case "staff_role": return `${name}: ${ROLE[text(d.old)] ?? ""} se ${ROLE[text(d.new)] ?? ""} banaya`;
    case "staff_removed": return `Staff hataya: ${name}`;
    case "staff_left": return `Dukaan chhodi: ${name}`;
    case "payment_gateway_connected": return "Razorpay joda";
    case "payment_gateway_activated": return "Online payment chalu kiya";
    case "payment_gateway_disconnected": return "Razorpay hataya";
    case "domain_live": return `Apna domain chalu hua: ${name}`;
    case "domain_removed": return `Apna domain hataya: ${name}`;
    case "business_plan_changed": return `Plan: ${text(d.old)} se ${text(d.new)}`;
    default: return action.replaceAll("_", " ");
  }
}
