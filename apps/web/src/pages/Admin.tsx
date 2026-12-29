import { useState } from "react";
import { Link } from "react-router-dom";
import { useConfirm } from "../components/Confirm";
import { LogoutButton } from "../components/Session";
import { useToast } from "../components/Toast";
import { Alert, Badge, Button, buttonClass, EmptyState, Heading, Loading, PageError, Screen, TextField } from "../components/ui";
import { APP_NAME } from "../config";
import { adminBusinesses, allowLinkChange, isAdmin, pendingPlanPayments, reviewPlanPayment, type PendingPlanPayment } from "../lib/admin";
import { useBusiness } from "../lib/business";
import { dayOf, formatDay, formatTime, todayIST } from "../lib/dates";
import { dbErrorMessage } from "../lib/errors";
import { formatPaise } from "../lib/money";
import { PERIOD_DAYS, PLAN_NAMES, planPrice, screenshotLinks } from "../lib/plans";
import { useDebounced, useLoad } from "../lib/useLoad";

// /admin: only for profiles.role = 'admin'. The database checks that again on every
// request, so this page can't show or change anything for anyone else.
export default function Admin() {
  const { userId } = useBusiness();
  const admin = useLoad(`is-admin:${userId}`, isAdmin);

  if (admin.data === undefined && admin.loading) return <Loading />;
  if (admin.error) {
    return (
      <Screen>
        <PageError message={admin.error} onRetry={admin.reload} />
      </Screen>
    );
  }
  if (!admin.data) {
    return (
      <Screen action={<LogoutButton />}>
        <Heading title="Not allowed" hint="Ye page sirf admin ke liye hai." />
        <Link to="/dashboard" className={buttonClass("secondary")}>
          Go to dashboard
        </Link>
      </Screen>
    );
  }
  return <AdminPanel />;
}

function planLine(plan: PendingPlanPayment["business"]["plan"], expiresAt: string | null, today: string) {
  if (plan === "free") return "Free";
  if (!expiresAt) return `${PLAN_NAMES[plan]} (no end date)`;
  const ends = dayOf(expiresAt);
  return `${PLAN_NAMES[plan]} ${ends < today ? "ended" : "till"} ${formatDay(ends, today)}`;
}

function AdminPanel() {
  const today = todayIST();
  const toast = useToast();
  const [query, setQuery] = useState("");
  const search = useDebounced(query.trim());
  const pending = useLoad("admin-pending", async () => {
    const rows = await pendingPlanPayments();
    const links = await screenshotLinks(rows.flatMap((r) => (r.screenshot_path ? [r.screenshot_path] : [])));
    return { rows, links };
  });
  const businesses = useLoad(`admin-businesses:${search}`, () => adminBusinesses(search));

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-6">
      <div className="mb-6 flex min-h-11 items-center justify-between gap-3">
        <p className="text-lg font-bold text-accent">{APP_NAME}</p>
        <div className="flex gap-1">
          <Link to="/dashboard" className="flex h-11 items-center rounded-xl px-3 text-base font-medium text-gray-700">
            Dashboard
          </Link>
          <LogoutButton />
        </div>
      </div>
      <Heading title="Admin" hint="Plan payments check karo aur businesses dekho." />

      <h2 className="mb-3 text-xl font-bold">Plan payments to check{pending.data ? ` (${pending.data.rows.length})` : ""}</h2>
      {!pending.data && pending.loading && <Loading />}
      {!pending.data && pending.error && <PageError message={pending.error} onRetry={pending.reload} />}
      {pending.data?.rows.length === 0 && <EmptyState title="No payments waiting." />}
      {pending.data && pending.data.rows.length > 0 && (
        <ul className="mb-8 space-y-3">
          {pending.data.rows.map((p) => (
            <PendingCard
              key={p.id}
              payment={p}
              screenshot={p.screenshot_path ? pending.data!.links.get(p.screenshot_path) : undefined}
              today={today}
              onDone={(text) => {
                toast(text);
                pending.reload();
                businesses.reload();
              }}
            />
          ))}
        </ul>
      )}

      <h2 className="mt-8 mb-3 text-xl font-bold">Businesses</h2>
      <TextField
        label="Search"
        type="search"
        placeholder="Name or link"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        maxLength={100}
        autoComplete="off"
      />
      {!businesses.data && businesses.loading && <Loading />}
      {!businesses.data && businesses.error && <PageError message={businesses.error} onRetry={businesses.reload} />}
      {businesses.data?.length === 0 && <EmptyState title="No business found." hint="Naam ya link ka thoda hissa likh ke dekho." />}
      {businesses.data && businesses.data.length > 0 && (
        <ul className="divide-y divide-gray-200 overflow-hidden rounded-2xl border border-gray-200">
          {businesses.data.map((b) => (
            <li key={b.id} className="px-4 py-3">
              <p className="text-lg font-semibold break-words">
                {b.name} <span className="text-base font-normal text-gray-600">/s/{b.slug}</span>
              </p>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-gray-700">
                <Badge tone={b.plan === "free" ? "gray" : "green"}>{planLine(b.plan, b.plan_expires_at, today)}</Badge>
                <span>
                  <span className="capitalize">{b.type}</span> · {b.customers === 1 ? "1 customer" : `${b.customers} customers`} · joined{" "}
                  {formatDay(dayOf(b.created_at), today)}
                </span>
              </p>
              <AllowLinkChange id={b.id} name={b.name} />
            </li>
          ))}
        </ul>
      )}
      {businesses.data?.length === 200 && <p className="mt-2 text-sm text-gray-600">Showing the newest 200. Search to find others.</p>}
    </main>
  );
}

function AllowLinkChange({ id, name }: { id: string; name: string }) {
  const confirm = useConfirm();
  const toast = useToast();
  async function allow() {
    const ok = await confirm({
      title: `Let ${name} change its link again?`,
      message: "Shops can change their link once in 30 days. This allows one more change now. The old link keeps working.",
      confirmLabel: "Haan, allow karo",
    });
    if (!ok) return;
    const error = await allowLinkChange(id);
    toast(error ? dbErrorMessage(error) : `${name} can change its link now.`);
  }
  return (
    <button type="button" onClick={allow} className="min-h-12 text-base font-medium text-accent underline">
      Allow link change
    </button>
  );
}

type CardProps = { payment: PendingPlanPayment; screenshot?: string; today: string; onDone: (message: string) => void };

function PendingCard({ payment: p, screenshot, today, onDone }: CardProps) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const confirm = useConfirm();
  const name = p.business.name;
  // The shop's app sends the amount, so check it against the price before verifying.
  const price = planPrice(p.plan, p.period);

  async function review(verify: boolean) {
    const ok = await confirm(
      verify
        ? {
            title: `Verify ${formatPaise(p.amount_paise)} from ${name}?`,
            message: `Check the UTR in your bank app first. They get ${PLAN_NAMES[p.plan]} for ${PERIOD_DAYS[p.period]} days.`,
            confirmLabel: "Haan, verify karo",
          }
        : { title: `Reject the payment from ${name}?`, message: "Their plan does not change. They see your note.", confirmLabel: "Haan, reject karo", danger: true },
    );
    if (!ok) return;
    setBusy(true);
    setError("");
    const { result, error } = await reviewPlanPayment(p.id, verify, note);
    setBusy(false);
    if (error || !result) return setError(error ? dbErrorMessage(error) : "Save nahi hua. Phir try karo.");
    onDone(
      verify && result.plan_expires_at
        ? `Verified. ${name} is on ${PLAN_NAMES[p.plan]} till ${formatDay(dayOf(result.plan_expires_at), today)}.`
        : `Rejected the payment from ${name}.`,
    );
  }

  return (
    <li className="rounded-2xl border border-gray-200 p-4">
      <p className="text-lg font-semibold break-words">
        {name} <span className="text-base font-normal text-gray-600">/s/{p.business.slug}</span>
      </p>
      <p className="text-base">
        {PLAN_NAMES[p.plan]} · {p.period === "yearly" ? "1 year" : "1 month"} · <strong>{formatPaise(p.amount_paise)}</strong>
      </p>
      {p.amount_paise !== price && (
        <p className="text-base font-semibold text-red-700">
          The price is {formatPaise(price)}. Check the amount you received.
        </p>
      )}
      <p className="text-base">
        UTR: <span className="font-mono font-semibold break-all">{p.reference}</span>
      </p>
      <p className="text-sm text-gray-600">
        Sent {formatTime(p.created_at)} · now on {planLine(p.business.plan, p.business.plan_expires_at, today)}
      </p>
      {screenshot && (
        <a href={screenshot} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block py-2 text-base font-medium text-accent underline">
          View screenshot
        </a>
      )}
      {error && (
        <div className="mt-3">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      <div className="mt-3">
        <TextField label="Note to the shop (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="e.g. UTR not found" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button size="sm" onClick={() => review(true)} disabled={busy}>
          Verify
        </Button>
        <Button size="sm" variant="secondary" onClick={() => review(false)} disabled={busy}>
          Reject
        </Button>
      </div>
    </li>
  );
}
