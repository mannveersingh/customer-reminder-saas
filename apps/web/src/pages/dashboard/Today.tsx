import { Link } from "react-router-dom";
import { DueGroups } from "../../components/DueCard";
import { buttonClass, EmptyState, Heading, Loading, PageError } from "../../components/ui";
import { AMC_WINDOW_DAYS } from "../../lib/assets";
import { hasService, hasShop, useCurrentBusiness } from "../../lib/business";
import { addDays, todayIST } from "../../lib/dates";
import { applyDueChange, openDues } from "../../lib/dues";
import { formatPaise } from "../../lib/money";
import { SECTIONS } from "../../lib/sections";
import { supabase } from "../../lib/supabase";
import { must, useLoad } from "../../lib/useLoad";

// Counts rows without loading them.
async function count(query: PromiseLike<{ count: number | null; error: unknown }>) {
  const r = await query;
  if (r.error) throw r.error;
  return r.count ?? 0;
}

// Service businesses: jobs for today (and late ones), services due in the next 7 days
// (late ones too), and AMCs ending in the next 60 days.
function serviceCounts(businessId: string, today: string) {
  const head = { count: "exact" as const, head: true };
  return Promise.all([
    count(supabase.from("jobs").select("id", head).eq("business_id", businessId).eq("status", "pending").lte("scheduled_on", today)),
    count(
      supabase
        .from("due_items")
        .select("id", head)
        .eq("business_id", businessId)
        .eq("kind", "service")
        .in("status", ["pending", "sent", "snoozed"])
        .lte("due_date", addDays(today, 7)),
    ),
    count(
      supabase
        .from("assets")
        .select("id", head)
        .eq("business_id", businessId)
        .gte("amc_expires_on", today)
        .lte("amc_expires_on", addDays(today, AMC_WINDOW_DAYS)),
    ),
  ]).then(([jobsToday, servicesDue, amcEnding]) => ({ jobsToday, servicesDue, amcEnding }));
}

async function loadToday(businessId: string, today: string, shop: boolean, service: boolean) {
  const [dues, newOrders, balances, serviceStats] = await Promise.all([
    openDues(businessId, { until: today }),
    shop
      ? supabase
          .from("orders")
          .select("id", { count: "exact", head: true })
          .eq("business_id", businessId)
          .eq("status", "new")
          .then((r) => {
            must(r);
            return r.count ?? 0;
          })
      : Promise.resolve(0),
    // Customers who owe money (udhaar). One row each, so this stays small.
    supabase
      .from("customer_summary")
      .select("balance_paise")
      .eq("business_id", businessId)
      .gt("balance_paise", 0)
      .then(must),
    service ? serviceCounts(businessId, today) : Promise.resolve(null),
  ]);
  const pendingPaise = (balances as { balance_paise: number }[]).reduce((sum, b) => sum + b.balance_paise, 0);
  return { dues, newOrders, pendingPaise, serviceStats };
}

// Two-line labels still fit the 48px tap height.
const QUICK = "py-1 leading-tight";

export default function Today() {
  const { business } = useCurrentBusiness();
  const today = todayIST();
  const shop = hasShop(business.type);
  const service = hasService(business.type);
  const page = useLoad(`today:${business.id}:${today}`, () => loadToday(business.id, today, shop, service));
  const stats = page.data?.serviceStats;

  const dues = page.data?.dues ?? [];
  const overdue = dues.filter((d) => d.due_date < today).length;
  const dueToday = dues.length - overdue;

  return (
    <>
      <Heading title="Today" hint={SECTIONS.today.hint} />

      {!page.data && page.loading && <Loading />}
      {page.error && <PageError message={page.error} onRetry={page.reload} />}

      {page.data && (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3">
            <Tile label="Due today" value={String(dueToday)} to="/dashboard/dues" />
            <Tile label="Overdue" value={String(overdue)} to="/dashboard/dues" alert={overdue > 0} />
            {shop && <Tile label="New orders" value={String(page.data.newOrders)} to="/dashboard/orders?status=new" />}
            {stats && <Tile label="Jobs today" value={String(stats.jobsToday)} to="/dashboard/jobs" />}
            {stats && <Tile label="Services due this week" value={String(stats.servicesDue)} to="/dashboard/dues" />}
            {stats && <Tile label="AMC ending soon" value={String(stats.amcEnding)} to="/dashboard/amc" alert={stats.amcEnding > 0} />}
            <Tile label="Pending payments" value={formatPaise(page.data.pendingPaise)} to="/dashboard/payments?tab=udhaar" />
          </div>

          <div className={`mb-8 grid gap-2 ${service ? "grid-cols-2" : "grid-cols-3"}`}>
            {service && (
              <Link to="/dashboard/jobs/new" className={buttonClass("secondary", QUICK, "sm")}>
                Add job
              </Link>
            )}
            <Link to="/dashboard/customers/new" className={buttonClass("secondary", QUICK, "sm")}>
              Add customer
            </Link>
            <Link to="/dashboard/dues/new" className={buttonClass("secondary", QUICK, "sm")}>
              Add due
            </Link>
            <Link to="/dashboard/payments/new" className={buttonClass("secondary", QUICK, "sm")}>
              Record payment
            </Link>
          </div>

          <h2 className="mb-1 text-xl font-bold">Aaj ke kaam</h2>
          <p className="mb-4 text-sm text-gray-600">Reminders due today, and late ones.</p>
          {dues.length === 0 ? (
            <EmptyState title="Aaj koi reminder nahi hai." hint="Nothing due today." />
          ) : (
            <DueGroups
              dues={dues}
              groups={["overdue", "today"]}
              business={business}
              today={today}
              onChange={(saved) => {
                // A snoozed item moves out of today's list.
                const next = applyDueChange(dues, saved).filter((d) => d.due_date <= today);
                page.setData({ ...page.data!, dues: next });
              }}
            />
          )}
          <Link to="/dashboard/dues" className={buttonClass("secondary")}>
            See all dues
          </Link>
        </>
      )}
    </>
  );
}

function Tile({ label, value, to, alert = false }: { label: string; value: string; to?: string; alert?: boolean }) {
  const body = (
    <>
      <span className="block text-sm text-gray-600">{label}</span>
      <span className={`block text-2xl font-bold ${alert ? "text-red-700" : ""}`}>{value}</span>
    </>
  );
  const box = "block min-h-20 rounded-xl border border-gray-200 p-3";
  return to ? (
    <Link to={to} className={`${box} hover:bg-gray-50`}>
      {body}
    </Link>
  ) : (
    <div className={box}>{body}</div>
  );
}
