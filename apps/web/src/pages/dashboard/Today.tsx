import { useState } from "react";
import { Link } from "react-router-dom";
import { PartWarning } from "../../components/Session";
import { Tasks } from "../../components/Tasks";
import { buttonClass, Heading, Loading, PageError } from "../../components/ui";
import { AMC_WINDOW_DAYS } from "../../lib/assets";
import { hasService, hasShop, profileGaps, useCurrentBusiness } from "../../lib/business";
import { addDays, todayIST } from "../../lib/dates";
import { formatPaise } from "../../lib/money";
import { shopVisits, type Visits } from "../../lib/reports";
import { SECTIONS } from "../../lib/sections";
import { supabase } from "../../lib/supabase";
import { buildTasks, loadTasks } from "../../lib/tasks";
import { loadParts, must, useLoad } from "../../lib/useLoad";

// dashboard_home() in 0009_brand_product.sql: one small request for all the big cards.
type Home = { orders_today: number; payments_to_check: number; dues_today: number; customers: number; month_sales_paise: number };

// Counts rows without loading them.
async function count(query: PromiseLike<{ count: number | null; error: unknown }>) {
  const r = await query;
  if (r.error) throw r.error;
  return r.count ?? 0;
}

// Service businesses: jobs for today (and late ones), and AMCs ending in the next 60 days.
function serviceCounts(businessId: string, today: string) {
  const head = { count: "exact" as const, head: true };
  return Promise.all([
    count(supabase.from("jobs").select("id", head).eq("business_id", businessId).eq("status", "pending").lte("scheduled_on", today)),
    count(
      supabase
        .from("assets")
        .select("id", head)
        .eq("business_id", businessId)
        .gte("amc_expires_on", today)
        .lte("amc_expires_on", addDays(today, AMC_WINDOW_DAYS)),
    ),
  ]).then(([jobsToday, amcEnding]) => ({ jobsToday, amcEnding }));
}

type Stats = { jobsToday: number; amcEnding: number };
type Extra = { home: Home; udhaarPaise: number | null; stats: Stats | null; visits: Visits | null };
const LABELS: Record<keyof Extra, string> = { home: "aaj ke numbers", udhaarPaise: "udhaar total", stats: "jobs aur AMC", visits: "page dekhne wale" };

// Every part on its own: one that fails leaves a gap and a small warning, never a dead page.
async function loadToday(businessId: string, today: string, opts: { shop: boolean; service: boolean; manages: boolean }) {
  const { service, manages } = opts;
  const [tasks, extra] = await Promise.all([
    loadTasks(businessId, today, opts),
    loadParts<Extra>({
      home: supabase.rpc("dashboard_home", { p_business_id: businessId }).then((r) => must(r) as Home),
      // Customers who owe money (udhaar). One row each, so this stays small.
      udhaarPaise: manages
        ? supabase
            .from("customer_summary")
            .select("balance_paise")
            .eq("business_id", businessId)
            .gt("balance_paise", 0)
            .then((r) => (must(r) as { balance_paise: number }[]).reduce((sum, b) => sum + b.balance_paise, 0))
        : null,
      stats: service && manages ? serviceCounts(businessId, today) : null,
      visits: manages ? shopVisits(businessId) : null,
    }),
  ]);
  const failed = [...tasks.failed, ...extra.failed.map((f) => ({ part: LABELS[f.part], error: f.error }))];
  return { ...extra.data, tasks: buildTasks(tasks.tasks, today), tasksMissing: tasks.failed.length > 0, failed };
}

// Two-line labels still fit the 48px tap height.
const QUICK = "py-1 leading-tight";

export default function Today() {
  const { business, isOwner, manages } = useCurrentBusiness();
  const today = todayIST();
  const shop = hasShop(business.type);
  const service = hasService(business.type);
  const page = useLoad(`today:${business.id}:${today}`, () => loadToday(business.id, today, { shop, service, manages }));
  const [done, setDone] = useState<string[]>([]);
  const home = page.data?.home;
  const stats = page.data?.stats;
  const udhaar = page.data?.udhaarPaise;
  const month = new Intl.DateTimeFormat("en-IN", { month: "long", timeZone: "Asia/Kolkata" }).format(new Date());

  return (
    <>
      <Heading title="Namaste! 🙏" hint={manages ? SECTIONS.today.hint : "Naye orders yahan dikhenge."} />

      {!page.data && page.loading && <Loading />}
      {page.error && <PageError message={page.error} onRetry={page.reload} />}

      {page.data && (
        <>
          {page.data.failed.length > 0 && (
            <PartWarning parts={page.data.failed.map((f) => f.part).join(", ")} error={page.data.failed[0].error} onRetry={page.reload} />
          )}
          <Tasks
            tasks={page.data.tasks.filter((t) => !done.includes(t.key))}
            business={business}
            today={today}
            incomplete={page.data.tasksMissing}
            onDone={(task) => setDone((keys) => [...keys, task.key])}
          />
          <div className="mb-5 grid grid-cols-2 gap-3">
            {shop && home && <StatCard label="Aaj ke orders" value={String(home.orders_today)} to="/dashboard/orders" />}
            {page.data.visits && <StatCard label="Aaj itne logo ne page dekha" value={String(page.data.visits.today)} to="/dashboard/reports" />}
            {manages && (
              <>
                {stats && <StatCard label="Aaj ke jobs" value={String(stats.jobsToday)} to="/dashboard/jobs" />}
                {home && <StatCard label="Aaj ke reminders" value={String(home.dues_today)} to="/dashboard/dues" />}
                {home && <StatCard label="Kul customers" value={String(home.customers)} to="/dashboard/customers" />}
                {typeof udhaar === "number" && <StatCard label="Udhaar baaki" value={formatPaise(udhaar)} to="/dashboard/payments?tab=udhaar" alert={udhaar > 0} />}
                {stats && <StatCard label="AMC khatam hone wale" value={String(stats.amcEnding)} to="/dashboard/amc" alert={stats.amcEnding > 0} />}
                {home && <StatCard label={`${month} ki bikri`} value={formatPaise(home.month_sales_paise)} to="/dashboard/reports" />}
              </>
            )}
          </div>

          {isOwner && <ProfilePrompt />}

          {manages && (
            <>
              <div className={`mb-8 grid gap-2 ${service ? "grid-cols-2" : "grid-cols-3"}`}>
                {service && (
                  <Link to="/dashboard/jobs/new" className={buttonClass("secondary", QUICK, "sm")}>
                    Job jodo
                  </Link>
                )}
                <Link to="/dashboard/customers/new" className={buttonClass("secondary", QUICK, "sm")}>
                  Customer jodo
                </Link>
                <Link to="/dashboard/dues/new" className={buttonClass("secondary", QUICK, "sm")}>
                  Reminder jodo
                </Link>
                <Link to="/dashboard/payments/new" className={buttonClass("secondary", QUICK, "sm")}>
                  Payment likho
                </Link>
              </div>
              <Link to="/dashboard/settings/share" className={buttonClass("primary", "mb-3")}>
                Dukaan ka link bhejo
              </Link>
              <Link to="/dashboard/dues" className={buttonClass("secondary")}>
                Saare reminders dekho
              </Link>
            </>
          )}
        </>
      )}
    </>
  );
}

function StatCard({ label, value, to, alert = false }: { label: string; value: string; to: string; alert?: boolean }) {
  return (
    <Link to={to} className="block min-h-24 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm hover:bg-gray-50">
      <span className="block text-base text-gray-700">{label}</span>
      <span className={`mt-1 block ${value.length > 7 ? "text-xl" : "text-3xl"} font-extrabold break-words ${alert ? "text-red-700" : "text-gray-900"}`}>{value}</span>
    </Link>
  );
}

// "Photo lagao": shown until the shop's page and link preview have what they need.
function ProfilePrompt() {
  const { business } = useCurrentBusiness();
  const gaps = profileGaps(business);
  if (gaps.length === 0) return null;
  const noPhoto = gaps.includes("photo");
  return (
    <Link to="/dashboard/settings/profile" className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-accent/30 bg-accent-soft p-4 text-accent-dark">
      <span>
        <span className="block text-lg font-bold">{noPhoto ? "Dukaan ki photo lagao" : "Dukaan ki profile poori karo"}</span>
        <span className="block text-base">
          {noPhoto ? "Link share karne par aapki photo dikhegi." : `Abhi baaki: ${gaps.join(", ")}.`}
        </span>
      </span>
      <span aria-hidden="true" className="text-2xl">
        ›
      </span>
    </Link>
  );
}
