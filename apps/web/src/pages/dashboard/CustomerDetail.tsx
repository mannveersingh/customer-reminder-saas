import { Link, useParams } from "react-router-dom";
import { DueCard } from "../../components/DueCard";
import { JobCard } from "../../components/JobCard";
import { useToast } from "../../components/Toast";
import { Badge, buttonClass, Card, EmptyState, Heading, Loading, PageError } from "../../components/ui";
import { assetLabel, customerAssets, type Asset } from "../../lib/assets";
import { hasService, hasShop, useCurrentBusiness } from "../../lib/business";
import { getCustomer, type CustomerSummary } from "../../lib/customers";
import { dayOf, dueLabel, formatDay, formatTime, todayIST } from "../../lib/dates";
import { applyDueChange, openDues } from "../../lib/dues";
import { customerJobs, type Job } from "../../lib/jobs";
import { logProblem } from "../../lib/errors";
import { formatPaise } from "../../lib/money";
import type { OrderItem } from "../../lib/orders";
import { supabase } from "../../lib/supabase";
import { must, useLoad } from "../../lib/useLoad";
import { formatPhone } from "../../lib/validation";

type Event = { key: string; sortAt: number; when: string; title: string; detail?: string; to?: string };

const ORDER_STATUS: Record<string, string> = { new: "New", confirmed: "Confirmed", delivered: "Delivered", cancelled: "Cancelled" };
const JOB_STATUS: Record<string, string> = { pending: "Pending", done: "Done", cancelled: "Cancelled" };
const METHODS: Record<string, string> = { cash: "Cash", upi: "UPI", other: "Other" };
const HISTORY_SIZE = 30;

// Payments and jobs have a date without a time. When it was saved on that same day, use the
// save time; otherwise (e.g. a payment written down later) place it at midday of that date.
function placeDay(day: string, savedAt: string) {
  if (dayOf(savedAt) === day) return { sortAt: Date.parse(savedAt), when: formatTime(savedAt) };
  return { sortAt: Date.parse(`${day}T12:00:00+05:30`), when: formatDay(day) };
}

// "Atta x 2, Dal x 1 aur 3 aur"
function itemsLine(items: OrderItem[]) {
  const more = items.length - 4;
  return items.slice(0, 4).map((i) => `${i.name} x ${i.qty}`).join(", ") + (more > 0 ? ` aur ${more} aur` : "");
}

async function loadCustomerPage(businessId: string, id: string, service: boolean) {
  const [customer, summary, dues, orders, jobs, payments, sent, assets, jobCards, visit] = await Promise.all([
    getCustomer(businessId, id),
    supabase
      .from("customer_summary")
      .select("orders_count, jobs_count, billed_paise, paid_paise, balance_paise")
      .eq("business_id", businessId)
      .eq("customer_id", id)
      .maybeSingle()
      .then(must),
    openDues(businessId, { customerId: id }),
    supabase
      .from("orders")
      .select("id, created_at, total_paise, status, items")
      .eq("business_id", businessId)
      .eq("customer_id", id)
      .order("created_at", { ascending: false })
      .limit(HISTORY_SIZE)
      .then(must),
    supabase
      .from("jobs")
      .select("id, created_at, scheduled_on, title, amount_paise, status")
      .eq("business_id", businessId)
      .eq("customer_id", id)
      .order("created_at", { ascending: false })
      .limit(HISTORY_SIZE)
      .then(must),
    supabase
      .from("payments")
      .select("id, paid_on, amount_paise, method, note, created_at")
      .eq("business_id", businessId)
      .eq("customer_id", id)
      .order("paid_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(HISTORY_SIZE)
      .then(must),
    supabase
      .from("due_items")
      .select("id, title, sent_at")
      .eq("business_id", businessId)
      .eq("customer_id", id)
      .not("sent_at", "is", null)
      .order("sent_at", { ascending: false })
      .limit(HISTORY_SIZE)
      .then(must),
    service ? customerAssets(businessId, id) : Promise.resolve([] as Asset[]),
    service ? customerJobs(businessId, id) : Promise.resolve([] as Job[]),
    supabase.rpc("customer_last_visit", { p_customer_id: id }).then(({ data, error }) => (error ? (logProblem("customer_last_visit", error), null) : data)), // nice to have
  ]);
  if (!customer) return null;

  const orderRows = orders as { id: string; created_at: string; total_paise: number; status: string; items: OrderItem[] }[];
  const events: Event[] = [
    { key: "added", sortAt: Date.parse(customer.created_at), when: formatTime(customer.created_at), title: "Customer added" },
    ...orderRows.map((o) => ({
      key: `o${o.id}`,
      sortAt: Date.parse(o.created_at),
      when: formatTime(o.created_at),
      title: `Order ${formatPaise(o.total_paise)}`,
      detail: `${ORDER_STATUS[o.status]} · ${itemsLine(o.items)}`,
      to: `/dashboard/orders/${o.id}`,
    })),
    ...(jobs as { id: string; created_at: string; scheduled_on: string | null; title: string; amount_paise: number; status: string }[]).map(
      (j) => ({
        key: `j${j.id}`,
        ...placeDay(j.scheduled_on ?? dayOf(j.created_at), j.created_at),
        title: `Job: ${j.title}`,
        detail: `${formatPaise(j.amount_paise)} · ${JOB_STATUS[j.status]}`,
      }),
    ),
    ...(payments as { id: string; paid_on: string; amount_paise: number; method: string; note: string | null; created_at: string }[]).map((p) => ({
      key: `p${p.id}`,
      ...placeDay(p.paid_on, p.created_at),
      title: `Payment received ${formatPaise(p.amount_paise)}`,
      detail: [METHODS[p.method], p.note].filter(Boolean).join(" · "),
    })),
    ...(sent as { id: string; title: string; sent_at: string }[]).map((d) => ({
      key: `r${d.id}`,
      sortAt: Date.parse(d.sent_at),
      when: formatTime(d.sent_at),
      title: `WhatsApp reminder sent: ${d.title}`,
    })),
  ];
  events.sort((a, b) => b.sortAt - a.sortAt);

  return { customer, summary: summary as CustomerSummary | null, dues, history: events.slice(0, 50), assets, jobs: jobCards, lastOrder: orderRows.find((o) => o.status !== "cancelled")?.created_at, lastVisit: visit as string | null };
}

export default function CustomerDetail() {
  const { id = "" } = useParams();
  const { business } = useCurrentBusiness();
  const today = todayIST();
  const service = hasService(business.type);
  const page = useLoad(`customer-page:${business.id}:${id}`, () => loadCustomerPage(business.id, id, service));
  const toast = useToast();

  if (page.loading && !page.data) return <Loading />;
  if (page.error) return <PageError message={page.error} onRetry={page.reload} />;
  if (!page.data) {
    return (
      <>
        <Heading title="Customer nahi mila" hint="Ye customer nahi mila." />
        <Link to="/dashboard/customers" className="font-medium text-accent underline">
          Customers par jao
        </Link>
      </>
    );
  }

  const { customer, summary, dues, history, assets, jobs, lastOrder, lastVisit } = page.data;
  const nextDue = dues[0]; // soonest first
  const balance = summary?.balance_paise ?? 0;
  // Each machine's next service is its open service reminder (dues are soonest first).
  const nextService = (assetId: string) => dues.find((d) => d.kind === "service" && d.asset?.id === assetId)?.due_date;
  const firstService = dues.find((d) => d.kind === "service")?.due_date;

  return (
    <>
      <Link to="/dashboard/customers" className="mb-3 inline-block py-2 text-base font-medium text-accent">
        ‹ Customers
      </Link>
      <h1 className="text-2xl font-bold break-words">{customer.name}</h1>
      <p className="mt-1 text-lg text-gray-800">{formatPhone(customer.phone)}</p>
      <div className="my-3 grid grid-cols-2 gap-3">
        <a href={`https://wa.me/91${customer.phone}`} target="_blank" rel="noopener noreferrer" className={buttonClass("primary", "", "sm")}>
          WhatsApp karo
        </a>
        <a href={`tel:+91${customer.phone}`} className={buttonClass("secondary", "", "sm")}>
          Call karo
        </a>
      </div>
      {customer.opt_out_reminders && (
        <div className="mb-2">
          <Badge>Opted out</Badge>
        </div>
      )}
      {customer.address && <p className="text-base whitespace-pre-line text-gray-700">{customer.address}</p>}
      {customer.notes && <p className="mt-1 text-base whitespace-pre-line text-gray-600">Note: {customer.notes}</p>}

      <dl className="mt-5 mb-2 grid grid-cols-2 gap-3">
        {hasShop(business.type) && <Stat label="Orders" value={String(summary?.orders_count ?? 0)} />}
        {hasService(business.type) && <Stat label="Jobs" value={String(summary?.jobs_count ?? 0)} />}
        <Stat label="Total paid" value={formatPaise(summary?.paid_paise ?? 0)} />
        <Stat
          label={balance < 0 ? "Advance" : "Udhaar (baaki)"}
          value={formatPaise(Math.abs(balance))}
          alert={balance > 0}
        />
        {lastOrder && <Stat label="Aakhri order" value={formatDay(dayOf(lastOrder), today)} />}
        {lastVisit && <Stat label="Aapka page dekha" value={formatDay(dayOf(lastVisit), today)} />}
        {nextDue && nextDue.kind !== "service" && (
          <Stat label={`Agla reminder: ${nextDue.title}`} value={dueLabel(nextDue.due_date, today)} alert={nextDue.due_date < today} />
        )}
        {service && firstService && (
          <Stat label="Next service" value={dueLabel(firstService, today)} alert={firstService < today} />
        )}
      </dl>
      <p className="mb-5 text-sm text-gray-600">Udhaar = deliver hue orders + poore hue jobs − mila hua payment.</p>

      <div className="mb-3 grid grid-cols-2 gap-3">
        <Link to={`/dashboard/dues/new?customer=${customer.id}`} className={buttonClass("secondary", "", "sm")}>
          + Reminder jodo
        </Link>
        <Link to={`/dashboard/payments/new?customer=${customer.id}`} className={buttonClass("secondary", "", "sm")}>
          Payment likho
        </Link>
      </div>
      <Link to={`/dashboard/customers/${customer.id}/edit`} className={buttonClass("secondary", "mb-8", "sm")}>
        Customer badlo
      </Link>

      {service && (
        <section className="mb-8">
          <h2 className="mb-1 text-lg font-bold">Machines</h2>
          <p className="mb-3 text-sm text-gray-600">Customer ki machines aur agli service.</p>
          {assets.length === 0 ? (
            <EmptyState title="Abhi koi machine nahi hai." hint="AC, RO ya koi bhi machine jodo, service reminder apne aap banega." />
          ) : (
            <ul className="divide-y divide-gray-200 overflow-hidden rounded-2xl border border-gray-200">
              {assets.map((a) => {
                const next = nextService(a.id);
                const amcOver = a.amc_expires_on !== null && a.amc_expires_on < today;
                return (
                  <li key={a.id}>
                    <Link to={`/dashboard/machines/${a.id}`} className="flex min-h-16 items-center justify-between gap-3 px-4 py-3 hover:bg-gray-50">
                      <span className="min-w-0">
                        <span className="block text-lg font-semibold break-words">
                          {assetLabel(a)}
                          {a.model ? <span className="font-normal text-gray-600"> · {a.model}</span> : null}
                        </span>
                        <span className={`block text-sm ${next && next < today ? "font-semibold text-red-700" : "text-gray-700"}`}>
                          {next
                            ? `Next service: ${formatDay(next, today)} (${dueLabel(next, today)})`
                            : a.service_interval_days
                              ? `Service every ${a.service_interval_days} days`
                              : "No service schedule"}
                        </span>
                        {a.amc_expires_on && (
                          <span className={`block text-sm ${amcOver ? "font-semibold text-red-700" : "text-gray-700"}`}>
                            AMC {amcOver ? "ended" : "till"} {formatDay(a.amc_expires_on, today)}
                          </span>
                        )}
                      </span>
                      <span aria-hidden="true" className="text-2xl text-gray-400">
                        ›
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          <Link to={`/dashboard/customers/${customer.id}/machines/new`} className={buttonClass("secondary", "mt-3")}>
            + Machine jodo
          </Link>
        </section>
      )}

      {service && (
        <section className="mb-8">
          <h2 className="mb-3 text-lg font-bold">Jobs</h2>
          {jobs.length === 0 ? (
            <EmptyState title="Abhi koi job nahi hai." />
          ) : (
            <ul className="space-y-3">
              {jobs.map((j) => (
                <JobCard
                  key={j.id}
                  job={j}
                  business={business}
                  today={today}
                  showCustomer={false}
                  onChanged={(text) => {
                    toast(text);
                    page.reload();
                  }}
                />
              ))}
            </ul>
          )}
          <Link to={`/dashboard/jobs/new?customer=${customer.id}`} className={buttonClass("secondary", "mt-3")}>
            + Add job
          </Link>
        </section>
      )}

      <h2 className="mb-1 text-lg font-bold">Aane wale reminders</h2>
      <p className="mb-3 text-sm text-gray-600">Kis cheez ka reminder kab hai.</p>
      {dues.length === 0 ? (
        <EmptyState title="Is customer ka koi reminder nahi hai." />
      ) : (
        <ul className="mb-8 space-y-3">
          {dues.map((d) => (
            <DueCard
              key={d.id}
              due={d}
              business={business}
              today={today}
              showCustomer={false}
              onChange={(saved) => page.setData({ ...page.data!, dues: applyDueChange(dues, saved) })}
            />
          ))}
        </ul>
      )}

      <Card title="History">
        <ol className="space-y-4">
          {history.map((e) => (
            <li key={e.key} className="border-l-4 border-gray-200 pl-3">
              <p className="text-sm text-gray-600">{e.when}</p>
              <p className="text-base font-medium">
                {e.to ? (
                  <Link to={e.to} className="underline">
                    {e.title}
                  </Link>
                ) : (
                  e.title
                )}
              </p>
              {e.detail && <p className="text-sm text-gray-700">{e.detail}</p>}
            </li>
          ))}
        </ol>
      </Card>
    </>
  );
}

function Stat({ label, value, alert = false }: { label: string; value: string; alert?: boolean }) {
  return (
    <div className="rounded-xl border border-gray-200 p-3">
      <dt className="text-sm text-gray-600">{label}</dt>
      <dd className={`text-xl font-bold ${alert ? "text-red-700" : ""}`}>{value}</dd>
    </div>
  );
}
