import { lazy, Suspense, useState, type ChangeEvent, type FormEvent } from "react";
import { CopyLink, PlanInfo } from "../../components/BusinessFields";
import { Alert, Badge, Button, buttonClass, Card, Heading, Loading, TextField } from "../../components/ui";
import { PLATFORM_UPI_ID } from "../../config";
import { effectivePlan, useCurrentBusiness, type Plan } from "../../lib/business";
import { formatTime } from "../../lib/dates";
import { dbErrorMessage } from "../../lib/errors";
import { checkPhoto, prepareScreenshot, type PreparedPhoto } from "../../lib/images";
import { formatPaise } from "../../lib/money";
import {
  listPlanPayments,
  PERIOD_DAYS,
  PLAN_LIMITS,
  PLAN_NAMES,
  PLAN_PAYMENTS_ON,
  planPrice,
  platformUpiLink,
  submitPlanPayment,
  type PaidPlan,
  type Period,
} from "../../lib/plans";
import { SECTIONS } from "../../lib/sections";
import { useLoad } from "../../lib/useLoad";
import { utrSchema } from "../../lib/validation";

const UpiQr = lazy(() => import("../../components/UpiQr"));

function limitText(n: number | null, what: string) {
  return n === null ? `Unlimited ${what}` : `${n} ${what}`;
}

export default function Plans() {
  const { business } = useCurrentBusiness();
  const history = useLoad(`plan-payments:${business.id}`, () => listPlanPayments(business.id));
  const current = effectivePlan(business);

  return (
    <>
      <Heading title="Plans" hint={SECTIONS.plans.hint} />
      <Card title="Your plan">
        <PlanInfo plan={business.plan} expiresAt={business.plan_expires_at} />
      </Card>

      <h2 className="mb-3 text-lg font-bold">Compare plans</h2>
      <ul className="mb-6 space-y-3">
        {PLAN_LIMITS.map((l) => (
          <li key={l.plan} className={`rounded-2xl border-2 p-4 ${l.plan === current ? "border-accent" : "border-gray-200"}`}>
            <div className="flex items-start justify-between gap-3">
              <p className="text-xl font-bold">{PLAN_NAMES[l.plan]}</p>
              {l.plan === current && <Badge tone="green">Current plan</Badge>}
            </div>
            <p className="mt-1 text-base font-semibold">
              {l.plan === "free"
                ? "₹0"
                : `${formatPaise(planPrice(l.plan, "monthly"))} / month · ${formatPaise(planPrice(l.plan, "yearly"))} / year`}
            </p>
            <ul className="mt-2 space-y-1 text-base text-gray-700">
              <li>{limitText(l.customers, "customers")}</li>
              <li>{limitText(l.products, "products")}</li>
              <li>{l.ordersPerMonth === null ? "Unlimited online orders" : `${l.ordersPerMonth} online orders a month`}</li>
              <li>WhatsApp reminders, udhaar and payments</li>
            </ul>
          </li>
        ))}
      </ul>
      <p className="-mt-3 mb-6 text-sm text-gray-600">
        If a paid plan ends, Free limits apply until you renew. Nothing is deleted.
      </p>

      {PLAN_PAYMENTS_ON ? (
        <Upgrade
          pending={history.data?.some((p) => p.status === "pending") ?? false}
          defaultPlan={business.plan === "free" ? "lite" : business.plan}
          onSent={history.reload}
        />
      ) : (
        <Alert>Online payment for plans is not set up yet. Please contact support to upgrade.</Alert>
      )}

      {history.loading && !history.data && <Loading />}
      {history.data && history.data.length > 0 && (
        <Card title="Your plan payments">
          <ul className="divide-y divide-gray-200">
            {history.data.map((p) => (
              <li key={p.id} className="py-3">
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0 break-words">
                    <span className="block font-semibold">
                      {PLAN_NAMES[p.plan]} · {p.period === "yearly" ? "1 year" : "1 month"} · {formatPaise(p.amount_paise)}
                    </span>
                    <span className="block text-sm text-gray-600">
                      {formatTime(p.created_at)} · UTR {p.reference}
                    </span>
                  </span>
                  <Badge tone={p.status === "verified" ? "green" : p.status === "rejected" ? "red" : "amber"}>
                    {p.status === "verified" ? "Verified" : p.status === "rejected" ? "Rejected" : "Checking"}
                  </Badge>
                </div>
                {p.review_note && <p className="mt-1 text-sm text-gray-700">Note: {p.review_note}</p>}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

type UpgradeProps = { pending: boolean; defaultPlan: Plan; onSent: () => void };

function Upgrade({ pending, defaultPlan, onSent }: UpgradeProps) {
  const { business } = useCurrentBusiness();
  const [plan, setPlan] = useState<PaidPlan>(defaultPlan === "pro" ? "pro" : "lite");
  const [period, setPeriod] = useState<Period>("monthly");
  const [utr, setUtr] = useState("");
  const [shot, setShot] = useState<PreparedPhoto | null>(null);
  const [shotState, setShotState] = useState<"idle" | "working">("idle");
  const [errors, setErrors] = useState<{ utr?: string; shot?: string }>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const amount = planPrice(plan, period);

  async function onShot(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setErrors((x) => ({ ...x, shot: undefined }));
    const problem = await checkPhoto(file);
    if (problem) return setErrors((x) => ({ ...x, shot: problem }));
    setShotState("working");
    try {
      setShot(await prepareScreenshot(file));
    } catch {
      setErrors((x) => ({ ...x, shot: "Could not read this image. Please try another one." }));
    }
    setShotState("idle");
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError("");
    const parsed = utrSchema.safeParse(utr);
    if (!parsed.success) return setErrors({ utr: parsed.error.issues[0].message });
    setErrors({});
    setBusy(true);
    const { error } = await submitPlanPayment(business.id, { plan, period, reference: parsed.data, screenshot: shot });
    setBusy(false);
    if (error) {
      if (error.code === "23505") return setErrors({ utr: "This UTR was already sent." });
      return setFormError("details" in error ? dbErrorMessage(error) : error.message);
    }
    setSent(true);
    setUtr("");
    setShot(null);
    onSent();
  }

  if (sent) {
    return (
      <Alert tone="success">
        <strong>Payment sent for checking.</strong> We verify every payment and switch on your plan within 24 hours. Payment
        check karke 24 ghante ke andar plan chalu kar denge.
        <Button variant="secondary" size="sm" className="mt-3" onClick={() => setSent(false)}>
          Send another payment
        </Button>
      </Alert>
    );
  }

  return (
    <Card title="Upgrade or renew">
      {pending && <Alert tone="warning">You have a payment waiting to be checked. You don't need to pay again.</Alert>}

      <p className="mb-1 text-base font-medium">1. Choose a plan</p>
      <div className="mb-2 grid grid-cols-2 gap-2">
        {(["lite", "pro"] as const).map((p) => (
          <Button key={p} size="sm" variant={plan === p ? "primary" : "secondary"} aria-pressed={plan === p} onClick={() => setPlan(p)}>
            {PLAN_NAMES[p]}
          </Button>
        ))}
      </div>
      <div className="mb-5 grid grid-cols-2 gap-2">
        {(["monthly", "yearly"] as const).map((p) => (
          <Button key={p} size="sm" variant={period === p ? "primary" : "secondary"} aria-pressed={period === p} onClick={() => setPeriod(p)}>
            {p === "monthly" ? "1 month" : "1 year"}
          </Button>
        ))}
      </div>

      <p className="mb-1 text-base font-medium">
        2. Pay {formatPaise(amount)} for {PLAN_NAMES[plan]}, {PERIOD_DAYS[period]} days
      </p>
      <a href={platformUpiLink(plan, period, business.slug)} className={buttonClass("primary", "mb-3")}>
        Pay {formatPaise(amount)} via UPI
      </a>
      <div className="mb-3 flex flex-col items-center rounded-2xl border border-gray-200 p-4">
        <Suspense fallback={<div className="aspect-square w-56 max-w-full" />}>
          <UpiQr value={platformUpiLink(plan, period, business.slug)} />
        </Suspense>
        <p className="mt-2 text-sm text-gray-600">Or scan with any UPI app, or pay to this UPI ID:</p>
      </div>
      <CopyLink url={PLATFORM_UPI_ID} what="UPI ID" />

      <form onSubmit={onSubmit} noValidate>
        <p className="mb-1 text-base font-medium">3. Send us the payment details</p>
        {formError && <Alert tone="error">{formError}</Alert>}
        <TextField
          label="UTR / UPI reference number"
          inputMode="text"
          autoCapitalize="characters"
          autoComplete="off"
          value={utr}
          onChange={(e) => {
            setUtr(e.target.value);
            setErrors((x) => ({ ...x, utr: undefined }));
          }}
          placeholder="e.g. 412345678901"
          hint="UPI app mein payment kholo, wahan 12 digit ka UTR / Ref No. milega."
          error={errors.utr}
        />
        <div className="mb-5">
          <p className="mb-1 text-base font-medium">Screenshot (optional)</p>
          <label className={buttonClass("secondary", "cursor-pointer", "sm")}>
            {shotState === "working" ? "Preparing…" : shot ? "Change screenshot" : "Add screenshot"}
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={onShot} className="sr-only" disabled={shotState === "working"} />
          </label>
          {shot && <p className="mt-1 text-sm text-gray-600">Screenshot ready ({Math.round(shot.main.size / 1024)} KB)</p>}
          {errors.shot && <p className="mt-1 text-sm font-medium text-red-700">{errors.shot}</p>}
        </div>
        <Button type="submit" disabled={busy || shotState === "working"}>
          {busy ? "Sending…" : "Submit payment"}
        </Button>
        <p className="mt-2 text-sm text-gray-600">We check every payment and switch on your plan within 24 hours.</p>
      </form>
    </Card>
  );
}
