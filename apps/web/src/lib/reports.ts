import { toCsv } from "./csv";
import { supabase } from "./supabase";
import { must } from "./useLoad";

// month_report() and shop_activity() in 0011_shop_insights.sql.
export type MonthReport = {
  orders: number;
  orders_paise: number;
  jobs: number;
  jobs_paise: number;
  received_paise: number;
  buyers: number;
  repeat_buyers: number;
  reminders_sent: number;
  came_back: number;
  came_back_paise: number;
  products: { name: string; qty: number; paise: number }[];
  months: { month: string; paise: number }[];
};

export type Visits = {
  today: number;
  today_repeats: number;
  visitors: number;
  repeats: number;
  days: { day: string; visitors: number }[];
  products: { id: string; name: string; viewers: number }[];
};

export async function monthReport(businessId: string, month: string) {
  return must(await supabase.rpc("month_report", { p_business_id: businessId, p_month: month })) as MonthReport;
}

export async function shopVisits(businessId: string, days = 7) {
  return must(await supabase.rpc("shop_activity", { p_business_id: businessId, p_days: days })) as Visits;
}

export const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

// The first day of this month and the 11 before it, newest first.
export function lastMonths(today: string): string[] {
  const [y, m] = today.split("-").map(Number);
  return Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 10));
}

export const monthName = (month: string, style: "long" | "short" = "long") =>
  new Intl.DateTimeFormat("en-IN", { month: style, ...(style === "long" && { year: "numeric" }), timeZone: "UTC" }).format(new Date(`${month}T00:00:00Z`));

const rupees = (paise: number) => (paise / 100).toFixed(2);

export function reportCsv(month: string, r: MonthReport): string {
  return toCsv([
    ["Report", monthName(month)],
    ["Kul bikri (Rs)", rupees(r.orders_paise + r.jobs_paise)],
    ["Orders", r.orders],
    ["Orders (Rs)", rupees(r.orders_paise)],
    ["Jobs poore", r.jobs],
    ["Jobs (Rs)", rupees(r.jobs_paise)],
    ["Payment mila (Rs)", rupees(r.received_paise)],
    ["Customers", r.buyers],
    ["Dobara aane wale customers", r.repeat_buyers],
    ["Dobara aane wale (%)", percent(r.repeat_buyers, r.buyers)],
    ["Reminder bheje", r.reminders_sent],
    ["Reminder ke baad orders", r.came_back],
    ["Reminder ke baad orders (Rs)", rupees(r.came_back_paise)],
    [],
    ["Product", "Kitne bike", "Bikri (Rs)"],
    ...r.products.map((p) => [p.name, p.qty, rupees(p.paise)]),
  ]);
}
