import { Link } from "react-router-dom";
import { DueGroups } from "../../components/DueCard";
import { buttonClass, EmptyState, Heading, Loading, PageError } from "../../components/ui";
import { AMC_WINDOW_DAYS } from "../../lib/assets";
import { hasService, hasShop, profileGaps, useCurrentBusiness } from "../../lib/business";
import { addDays, todayIST } from "../../lib/dates";
import { applyDueChange, openDues } from "../../lib/dues";
import { formatPaise } from "../../lib/money";
import { SECTIONS } from "../../lib/sections";
import { supabase } from "../../lib/supabase";
import { must, useLoad } from "../../lib/useLoad";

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

async function loadToday(businessId: string, today: string, service: boolean) {
  const [home, dues, balances, serviceStats] = await Promise.all([
    supabase.rpc("dashboard_home", { p_business_id: businessId }).then(must),
    openDues(businessId, { until: today }),
    // Customers who owe money (udhaar). One row each, so this stays small.
    supabase.from("customer_summary").select("balance_paise").eq("business_id", businessId).gt("balance_paise", 0).then(must),
    service ? serviceCounts(businessId, today) : Promise.resolve(null),
  ]);
  const udhaarPaise = (balances as { balance_paise: number }[]).reduce((sum, b) => sum + b.balance_paise, 0);
  return { home: home as Home, dues, udhaarPaise, serviceStats };
}

// Two-line labels still fit the 48px tap height.
const QUICK = "py-1 leading-tight";

export default function Today() {
  const { business } = useCurrentBusiness();
  const today = todayIST();
  const shop = hasShop(business.type);
  const service = hasService(business.type);
  const page = useLoad(`today:${business.id}:${today}`, () => loadToday(business.id, today, service));
  const home = page.data?.home;
  const stats = page.data?.serviceStats;
  const dues = page.data?.dues ?? [];
  const month = new Intl.DateTimeFormat("en-IN", { month: "long", timeZone: "Asia/Kolkata" }).format(new Date());

  return (
    <>
      <Heading title="Namaste! 🙏" hint={SECTIONS.today.hint} />

      {!page.data && page.loading && <Loading />}
      {page.error && <PageError message={page.error} onRetry={page.reload} />}

      {page.data && home && (
        <>
          {shop && home.payments_to_check > 0 && (
            <Link to="/dashboard/orders" className="mb-3 flex min-h-14 items-center justify-between gap-3 rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 text-amber-900">
              <span>
                <span className="block text-lg font-bold">{home.payments_to_check} payment check karna hai</span>
                <span className="block text-base">Bank ya UPI app mein dekho, phir Verify dabao.</span>
              </span>
              <span aria-hidden="true" className="text-2xl">
                ›
              </span>
            </Link>
          )}
          <div className="mb-5 grid grid-cols-2 gap-3">
            {shop && <StatCard label="Aaj ke orders" value={String(home.orders_today)} to="/dashboard/orders" />}
            {shop && <StatCard label="Payment check karo" value={String(home.payments_to_check)} to="/dashboard/orders" alert={home.payments_to_check > 0} />}
            {stats && <StatCard label="Aaj ke jobs" value={String(stats.jobsToday)} to="/dashboard/jobs" />}
            <StatCard label="Aaj ke reminders" value={String(home.dues_today)} to="/dashboard/dues" />
            <StatCard label="Kul customers" value={String(home.customers)} to="/dashboard/customers" />
            <StatCard label="Udhaar baaki" value={formatPaise(page.data.udhaarPaise)} to="/dashboard/payments?tab=udhaar" alert={page.data.udhaarPaise > 0} />
            {stats && <StatCard label="AMC khatam hone wale" value={String(stats.amcEnding)} to="/dashboard/amc" alert={stats.amcEnding > 0} />}
            <StatCard label={`${month} ki bikri`} value={formatPaise(home.month_sales_paise)} to={shop ? "/dashboard/orders" : "/dashboard/jobs"} />
          </div>

          <ProfilePrompt />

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

          <Link to="/dashboard/settings/share" className={buttonClass("primary", "mb-8")}>
            Dukaan ka link bhejo
          </Link>

          <h2 className="mb-1 text-xl font-bold">Aaj kisko yaad dilana hai</h2>
          <p className="mb-4 text-sm text-gray-600">Aaj ke aur pichle chhoote hue reminders.</p>
          {dues.length === 0 ? (
            <EmptyState title="Aaj koi reminder nahi hai." hint="Naye orders aur services ke reminders yahan apne aap aayenge." />
          ) : (
            <DueGroups
              dues={dues}
              groups={["overdue", "today"]}
              business={business}
              today={today}
              onChange={(saved) => {
                // A snoozed item moves out of today's list.
                const next = applyDueChange(dues, saved).filter((d) => d.due_date <= today);
                page.setData({ ...page.data!, dues: next, home: { ...home, dues_today: next.length } });
              }}
            />
          )}
          <Link to="/dashboard/dues" className={buttonClass("secondary")}>
            Saare reminders dekho
          </Link>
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
