import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CopyLink } from "../../components/BusinessFields";
import PaymentReview from "../../components/PaymentReview";
import { Alert, Badge, Button, EmptyState, Heading, Loading, PageError } from "../../components/ui";
import { effectivePlan, publicLink, useCurrentBusiness } from "../../lib/business";
import { formatTime, todayIST } from "../../lib/dates";
import { formatPaise } from "../../lib/money";
import {
  listClaimedPayments,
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
import { formatPhone } from "../../lib/validation";

const PAGE = 30;
const FILTERS: { id: OrderStatus | "all"; label: string }[] = [{ id: "all", label: "All" }, ...ORDER_STATUSES];

export function StatusBadge({ status }: { status: OrderStatus }) {
  const tone = status === "new" ? "amber" : status === "cancelled" ? "red" : status === "delivered" ? "green" : "gray";
  return <Badge tone={tone}>{ORDER_STATUSES.find((s) => s.id === status)?.label}</Badge>;
}

export default function Orders() {
  const { business, isOwner, manages } = useCurrentBusiness();
  const [params, setParams] = useSearchParams();
  const status = (FILTERS.find((f) => f.id === params.get("status"))?.id ?? "all") as OrderStatus | "all";
  const [limit, setLimit] = useState(PAGE);
  const list = useLoad(`orders:${business.id}:${status}:${limit}`, () => listOrders(business.id, status, limit));

  const claims = useLoad(`claims:${business.id}`, () => (manages ? listClaimedPayments(business.id) : Promise.resolve([])));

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
            Is mahine ke {monthLimit} online orders poore ho gaye. 1 tareekh tak naye order nahi aayenge.{" "}
            {isOwner && (
              <>
                <Link to="/dashboard/plans" className="font-semibold underline">
                  Plan upgrade karo
                </Link>
                , order aate rahenge.
              </>
            )}
          </Alert>
        ) : (
          <p className="mb-3 text-sm text-gray-600">
            This month: {month.data} of {monthLimit} online orders on your plan
          </p>
        )
      )}

      {claims.error && <PageError message={claims.error} onRetry={claims.reload} />}
      {claims.data && claims.data.length > 0 && (
        <section className="mb-6 rounded-2xl border-2 border-amber-300 p-4">
          <h2 className="text-lg font-bold">Payment check karo ({claims.data.length})</h2>
          <p className="mt-1 mb-3 text-sm text-gray-700">
            In customers ne kaha hai ki UPI se pay kar diya. Paisa seedha aapke UPI ID par aata hai, isliye app khud check nahi kar
            sakta: apne bank ya UPI app mein UTR aur amount dekho. Auto-verify tab aayega jab aap apna payment gateway jod paoge
            (agla phase).
          </p>
          <ul className="space-y-4">
            {claims.data.map((o) => (
              <li key={o.id}>
                <Link to={`/dashboard/orders/${o.id}`} className="mb-2 flex min-h-11 items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate text-lg font-semibold">{o.customer_name}</span>
                    <span className="block text-sm text-gray-600">
                      #{orderCode(o.id)} · +91 {formatPhone(o.customer_phone)} · {formatTime(o.created_at)}
                    </span>
                  </span>
                  <span className="shrink-0 text-lg font-bold">{formatPaise(o.total_paise)}</span>
                </Link>
                <PaymentReview
                  order={o}
                  onDone={() => {
                    claims.reload();
                    list.reload();
                  }}
                />
              </li>
            ))}
          </ul>
        </section>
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
          <EmptyState title="Abhi koi order nahi aaya." hint="Dukaan ka link customers ko bhejo:">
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
