import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CopyLink } from "../../components/BusinessFields";
import PaymentReview from "../../components/PaymentReview";
import { Alert, Badge, Button, EmptyState, Heading, Loading, PageError } from "../../components/ui";
import { effectivePlan, publicLink, useCurrentBusiness } from "../../lib/business";
import { formatTime, todayIST } from "../../lib/dates";
import { formatPaise } from "../../lib/money";
import {
  listOrders,
  ORDER_LIMITS,
  ORDER_STATUSES,
  orderCode,
  ordersThisMonth,
  paymentBadge,
  type OrderStatus,
} from "../../lib/orders";
import { SECTIONS } from "../../lib/sections";
import { useLoad } from "../../lib/useLoad";

const PAGE = 30;
const FILTERS: { id: OrderStatus | "all"; label: string }[] = [{ id: "all", label: "All" }, ...ORDER_STATUSES];

export function StatusBadge({ status }: { status: OrderStatus }) {
  const tone = status === "new" ? "amber" : status === "cancelled" ? "red" : status === "delivered" ? "green" : "gray";
  return <Badge tone={tone}>{ORDER_STATUSES.find((s) => s.id === status)?.label}</Badge>;
}

export default function Orders() {
  const { business } = useCurrentBusiness();
  const [params, setParams] = useSearchParams();
  const status = (FILTERS.find((f) => f.id === params.get("status"))?.id ?? "all") as OrderStatus | "all";
  const [limit, setLimit] = useState(PAGE);
  const list = useLoad(`orders:${business.id}:${status}:${limit}`, () => listOrders(business.id, status, limit));

  const monthLimit = ORDER_LIMITS[effectivePlan(business)];
  const today = todayIST();
  const month = useLoad(`orders-month:${business.id}:${today.slice(0, 7)}`, () =>
    monthLimit === null ? Promise.resolve(0) : ordersThisMonth(business.id, today),
  );

  return (
    <>
      <Heading title="Orders" hint={SECTIONS.orders.hint} />

      {monthLimit !== null && month.data !== undefined && (
        month.data >= monthLimit ? (
          <Alert tone="warning">
            This month's {monthLimit} online orders are used up, so your shop page can't take new orders until the 1st.{" "}
            <Link to="/dashboard/plans" className="font-semibold underline">
              Upgrade your plan
            </Link>{" "}
            to take more.
          </Alert>
        ) : (
          <p className="mb-3 text-sm text-gray-600">
            This month: {month.data} of {monthLimit} online orders on your plan
          </p>
        )
      )}

      <div className="mb-5 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter by status">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={status === f.id}
            onClick={() => {
              setLimit(PAGE);
              setParams(f.id === "all" ? {} : { status: f.id }, { replace: true });
            }}
            className={`min-h-11 shrink-0 rounded-full border-2 px-4 text-base font-semibold ${
              status === f.id ? "border-accent bg-accent-soft text-accent-dark" : "border-gray-200"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {!list.data && list.loading && <Loading />}
      {!list.data && list.error && <PageError message={list.error} onRetry={list.reload} />}

      {list.data?.rows.length === 0 &&
        (status === "all" ? (
          <EmptyState title="No orders yet." hint="Share your shop link so customers can order:">
            <CopyLink url={publicLink(business.slug)} />
          </EmptyState>
        ) : (
          <EmptyState title={`No ${FILTERS.find((f) => f.id === status)?.label.toLowerCase()} orders.`} />
        ))}

      {list.data && list.data.rows.length > 0 && (
        <>
          <ul className="divide-y divide-gray-200 overflow-hidden rounded-2xl border border-gray-200">
            {list.data.rows.map((o) => (
              <li key={o.id}>
                <Link to={`/dashboard/orders/${o.id}`} className="block px-4 py-3 hover:bg-gray-50">
                  <span className="flex items-start justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block truncate text-lg font-semibold">{o.customer_name}</span>
                      <span className="block text-sm text-gray-600">
                        #{orderCode(o.id)} · {formatTime(o.created_at)} · {o.items.length} {o.items.length === 1 ? "item" : "items"}
                      </span>
                    </span>
                    <span className="shrink-0 text-lg font-bold">{formatPaise(o.total_paise)}</span>
                  </span>
                  <span className="mt-2 flex flex-wrap gap-2">
                    <StatusBadge status={o.status} />
                    <Badge tone={paymentBadge(o).tone}>{paymentBadge(o).text}</Badge>
                  </span>
                </Link>
                {o.payment_claim === "payment_claimed" && (
                  <div className="px-4 pb-4">
                    <PaymentReview order={o} onDone={list.reload} />
                  </div>
                )}
              </li>
            ))}
          </ul>
          {list.data.total > list.data.rows.length && (
            <Button variant="secondary" className="mt-4" onClick={() => setLimit((n) => n + PAGE)} disabled={list.loading}>
              Show more ({list.data.total - list.data.rows.length} left)
            </Button>
          )}
        </>
      )}
    </>
  );
}
