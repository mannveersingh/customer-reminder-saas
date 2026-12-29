import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ReminderButton } from "../../components/ReminderButton";
import { Button, buttonClass, EmptyState, Heading, Loading, PageError } from "../../components/ui";
import { useCurrentBusiness } from "../../lib/business";
import { formatDay, todayIST } from "../../lib/dates";
import { formatPaise } from "../../lib/money";
import { listPayments, METHOD_LABELS, paymentTotals, udhaarList, type Method } from "../../lib/payments";
import { reminderMessage } from "../../lib/reminders";
import { SECTIONS } from "../../lib/sections";
import { useLoad } from "../../lib/useLoad";
import { formatPhone } from "../../lib/validation";

const PERIODS = [
  { id: "today", label: "Today" },
  { id: "month", label: "This month" },
  { id: "all", label: "All" },
] as const;
type PeriodId = (typeof PERIODS)[number]["id"];
const METHODS: (Method | "all")[] = ["all", "cash", "upi", "other"];
const PAGE = 50;

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`min-h-11 shrink-0 rounded-full border-2 px-4 text-base font-semibold ${
        active ? "border-accent bg-accent-soft text-accent-dark" : "border-gray-200"
      }`}
    >
      {children}
    </button>
  );
}

export default function Payments() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "udhaar" ? "udhaar" : "received";
  const show = (next: "received" | "udhaar") => setParams(next === "udhaar" ? { tab: "udhaar" } : {}, { replace: true });

  return (
    <>
      <Heading title="Payments" hint={SECTIONS.payments.hint} />
      <Link to="/dashboard/payments/new?back=payments" className={buttonClass("primary", "mb-5")}>
        + Payment likho
      </Link>
      <div className="mb-5 grid grid-cols-2 gap-2" role="group" aria-label="Show">
        {(["received", "udhaar"] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={tab === t}
            onClick={() => show(t)}
            className={`min-h-12 rounded-xl border-2 text-base font-semibold ${
              tab === t ? "border-accent bg-accent-soft text-accent-dark" : "border-gray-200"
            }`}
          >
            {t === "received" ? "Received" : "Udhaar (baaki)"}
          </button>
        ))}
      </div>
      {tab === "received" ? <Received /> : <UdhaarList />}
    </>
  );
}

function Received() {
  const { business } = useCurrentBusiness();
  const today = todayIST();
  const [params, setParams] = useSearchParams();
  const period = (PERIODS.find((p) => p.id === params.get("period"))?.id ?? "month") as PeriodId;
  // Only the known methods; anything else in the link means all methods.
  const method = (Object.keys(METHOD_LABELS) as Method[]).find((m) => m === params.get("method")) ?? null;
  const [limit, setLimit] = useState(PAGE);
  const filter = { from: period === "today" ? today : period === "month" ? `${today.slice(0, 8)}01` : null, method };
  const key = `${business.id}:${filter.from}:${filter.method}`;
  const list = useLoad(`payments:${key}:${limit}`, () => listPayments(business.id, filter, limit));
  const totals = useLoad(`payment-totals:${key}`, () => paymentTotals(business.id, filter));

  function setFilter(next: { period?: PeriodId; method?: Method | null }) {
    const p = next.period ?? period;
    const m = next.method === undefined ? method : next.method;
    setLimit(PAGE);
    setParams({ ...(p !== "month" ? { period: p } : {}), ...(m ? { method: m } : {}) }, { replace: true });
  }

  return (
    <>
      <div className="mb-2 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Period">
        {PERIODS.map((p) => (
          <Chip key={p.id} active={period === p.id} onClick={() => setFilter({ period: p.id })}>
            {p.label}
          </Chip>
        ))}
      </div>
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Paid by">
        {METHODS.map((m) => (
          <Chip key={m} active={(method ?? "all") === m} onClick={() => setFilter({ method: m === "all" ? null : m })}>
            {m === "all" ? "All" : METHOD_LABELS[m]}
          </Chip>
        ))}
      </div>

      {totals.data && (
        <p className="mb-4 rounded-xl bg-accent-soft p-4 text-lg" aria-live="polite">
          <strong className="text-2xl text-accent-dark">{formatPaise(totals.data.total)}</strong>{" "}
          received · {totals.data.count === 1 ? "1 payment" : `${totals.data.count} payments`}
        </p>
      )}

      {!list.data && list.loading && <Loading />}
      {!list.data && list.error && <PageError message={list.error} onRetry={list.reload} />}
      {list.data?.length === 0 && <EmptyState title="Yahan koi payment nahi hai." hint="Filter badal ke dekho, ya + Payment likho se likho." />}
      {list.data && list.data.length > 0 && (
        <>
          <ul className="divide-y divide-gray-200 overflow-hidden rounded-2xl border border-gray-200">
            {list.data.map((p) => (
              <li key={p.id}>
                <Link
                  to={`/dashboard/customers/${p.customer.id}`}
                  className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 px-4 py-3 hover:bg-gray-50"
                >
                  <span className="min-w-0 flex-[1_1_10rem]">
                    <span className="block text-lg font-semibold break-words">{p.customer.name}</span>
                    <span className="block text-sm text-gray-600">
                      {formatDay(p.paid_on, today)} · {METHOD_LABELS[p.method]}
                      {p.note ? ` · ${p.note}` : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-lg font-bold">{formatPaise(p.amount_paise)}</span>
                </Link>
              </li>
            ))}
          </ul>
          {totals.data && totals.data.count > list.data.length && (
            <Button variant="secondary" className="mt-4" onClick={() => setLimit((n) => n + PAGE)} disabled={list.loading}>
              Show more ({totals.data.count - list.data.length} left)
            </Button>
          )}
        </>
      )}
    </>
  );
}

function UdhaarList() {
  const { business } = useCurrentBusiness();
  const today = todayIST();
  const list = useLoad(`udhaar:${business.id}`, () => udhaarList(business.id));
  const total = (list.data ?? []).reduce((sum, u) => sum + u.balance_paise, 0);

  if (!list.data && list.loading) return <Loading />;
  if (!list.data && list.error) return <PageError message={list.error} onRetry={list.reload} />;
  if (!list.data || list.data.length === 0) return <EmptyState title="Kisi ka udhaar baaki nahi hai." hint="Sabka hisaab saaf hai." />;

  // Customers who said STOP are not in the list with reminder buttons. What they owe is still
  // shown, further down.
  const remind = list.data.filter((u) => !u.opt_out_reminders);
  const stopped = list.data.filter((u) => u.opt_out_reminders);
  const card = (u: (typeof remind)[number]) => (
    <li key={u.customer_id} className="rounded-2xl border border-gray-200 p-4">
      {/* A big amount moves under a long name instead of squeezing it. */}
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <Link to={`/dashboard/customers/${u.customer_id}`} className="min-w-0 flex-[1_1_10rem] underline-offset-2 hover:underline">
          <span className="block text-lg font-semibold break-words">{u.name}</span>
          <span className="block text-sm text-gray-600">{formatPhone(u.phone)}</span>
        </Link>
        <span className="shrink-0 text-xl font-bold text-red-700">{formatPaise(u.balance_paise)}</span>
      </div>
      <div className="mt-3 space-y-2">
        {!u.opt_out_reminders && (
          <ReminderButton
            phone={u.phone}
            message={reminderMessage({
              kind: "payment",
              title: "Udhaar",
              dueDate: today,
              amountPaise: u.balance_paise,
              customerName: u.name,
              shop: business,
              today,
            })}
          />
        )}
        <Link to={`/dashboard/payments/new?customer=${u.customer_id}&back=udhaar`} className={buttonClass("secondary", "", "sm")}>
          Payment likho
        </Link>
      </div>
    </li>
  );

  return (
    <>
      <p className="mb-1 rounded-xl bg-red-50 p-4 text-lg">
        <strong className="text-2xl text-red-800">{formatPaise(total)}</strong> baaki ·{" "}
        {list.data.length === 1 ? "1 customer" : `${list.data.length} customers`}
      </p>
      <p className="mb-4 text-sm text-gray-600">Udhaar = deliver hue orders + poore hue jobs − mila hua payment.</p>
      <ul className="space-y-3">{remind.map(card)}</ul>
      {stopped.length > 0 && (
        <>
          <h2 className="mt-8 mb-1 text-lg font-bold">Reminder band hai (STOP)</h2>
          <p className="mb-3 text-base text-gray-600">Inhone reminder ke liye mana kiya hai. Message mat bhejo.</p>
          <ul className="space-y-3">{stopped.map(card)}</ul>
        </>
      )}
    </>
  );
}
