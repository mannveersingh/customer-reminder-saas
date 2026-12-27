import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { assetLabel } from "../lib/assets";
import type { Business } from "../lib/business";
import { dueLabel, formatDay } from "../lib/dates";
import { dbErrorMessage } from "../lib/errors";
import { completeJob, jobPaid, type Job } from "../lib/jobs";
import { formatPaise, paiseToInput } from "../lib/money";
import { supabase } from "../lib/supabase";
import { amountSchema, cancelReasonSchema } from "../lib/validation";
import { Alert, Badge, Button, buttonClass, TextArea, TextField } from "./ui";

type Method = "cash" | "upi" | "other";
const METHODS: { value: Method; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "other", label: "Other" },
];

function MethodPicker({ value, onChange }: { value: Method | ""; onChange: (m: Method) => void }) {
  return (
    <>
      <p className="mb-1 text-base font-medium">Paid by</p>
      <div className="mb-3 grid grid-cols-3 gap-2">
        {METHODS.map((m) => (
          <Button key={m.value} size="sm" variant={value === m.value ? "primary" : "secondary"} aria-pressed={value === m.value} onClick={() => onChange(m.value)}>
            {m.label}
          </Button>
        ))}
      </div>
    </>
  );
}

type Props = {
  job: Job;
  business: Business;
  today: string;
  showCustomer?: boolean;
  // After a change; the page reloads and can show the message.
  onChanged: (message: string) => void;
};

const PAYMENT_BADGE = {
  paid: { tone: "green", text: "Paid" },
  partial: { tone: "amber", text: "Part paid" },
  pending: { tone: "red", text: "Not paid" },
} as const;

export function JobCard({ job, business, today, showCustomer = true, onChanged }: Props) {
  const [mode, setMode] = useState<"actions" | "done" | "cancel" | "pay">("actions");
  const [choice, setChoice] = useState<"full" | "part" | null>(null);
  const [method, setMethod] = useState<Method | "">("");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const paid = jobPaid(job);
  const due = Math.max(0, job.amount_paise - paid);
  const machine = job.asset ? assetLabel(job.asset) : null;
  const late = job.status === "pending" && job.scheduled_on !== null && job.scheduled_on < today;

  function back() {
    setMode("actions");
    setChoice(null);
    setError("");
  }

  async function finish(paidPaise: number) {
    if (paidPaise > 0 && !method) return setError("Choose how they paid.");
    setBusy(true);
    setError("");
    const { nextServiceOn, error } = await completeJob(job.id, paidPaise, paidPaise > 0 ? method : null);
    setBusy(false);
    if (error) return setError(dbErrorMessage(error));
    onChanged(nextServiceOn ? `Job done. Next ${machine} service: ${formatDay(nextServiceOn, today)}.` : "Job done.");
  }

  function onPaid(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (choice === "full") return void finish(job.amount_paise);
    const parsed = amountSchema.safeParse(amount);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    if (parsed.data > job.amount_paise) return setError(`That is more than the job amount of ${formatPaise(job.amount_paise)}.`);
    void finish(parsed.data);
  }

  // A payment after the job was done (udhaar paid later).
  async function onLaterPayment(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsed = amountSchema.safeParse(amount);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    if (parsed.data > due) return setError(`That is more than the ${formatPaise(due)} still due.`);
    if (!method) return setError("Choose how they paid.");
    setBusy(true);
    setError("");
    const { error } = await supabase.from("payments").insert({
      business_id: business.id,
      customer_id: job.customer.id,
      job_id: job.id,
      amount_paise: parsed.data,
      method,
      paid_on: today,
      note: `Job: ${job.title}`.slice(0, 500),
    });
    setBusy(false);
    if (error) return setError(dbErrorMessage(error));
    onChanged("Payment saved.");
  }

  async function onCancel(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsed = cancelReasonSchema.safeParse(reason);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setBusy(true);
    setError("");
    const { error } = await supabase
      .from("jobs")
      .update({ status: "cancelled", cancel_reason: parsed.data })
      .eq("business_id", business.id)
      .eq("id", job.id)
      .eq("status", "pending");
    setBusy(false);
    if (error) return setError(dbErrorMessage(error));
    onChanged("Job cancelled.");
  }

  let when = "";
  if (job.status === "pending") when = job.scheduled_on ? dueLabel(job.scheduled_on, today) : "No date";
  else if (job.status === "done" && job.done_on) when = `Done ${formatDay(job.done_on, today)}`;
  else if (job.scheduled_on) when = formatDay(job.scheduled_on, today);

  return (
    <li className="rounded-2xl border border-gray-200 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {showCustomer && (
            <Link to={`/dashboard/customers/${job.customer.id}`} className="block text-lg font-semibold break-words underline-offset-2 hover:underline">
              {job.customer.name}
            </Link>
          )}
          <p className={`break-words ${showCustomer ? "text-base" : "text-lg font-semibold"}`}>{job.title}</p>
          {machine && (
            <p className="text-sm text-gray-600">
              {machine}
              {job.asset?.model ? ` · ${job.asset.model}` : ""}
            </p>
          )}
        </div>
        <p className={`shrink-0 text-base font-semibold ${late ? "text-red-700" : "text-gray-700"}`}>{when}</p>
      </div>

      {job.amount_paise > 0 && <p className="mt-1 text-base font-semibold">{formatPaise(job.amount_paise)}</p>}
      {job.note && <p className="mt-1 text-sm whitespace-pre-line text-gray-700">Note: {job.note}</p>}
      {job.status === "pending" && job.customer.address && (
        <p className="mt-1 text-sm whitespace-pre-line text-gray-600">{job.customer.address}</p>
      )}

      {job.status === "done" && job.amount_paise > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Badge tone={PAYMENT_BADGE[job.payment_status].tone}>{PAYMENT_BADGE[job.payment_status].text}</Badge>
          {job.payment_status === "partial" && <span className="text-sm text-gray-700">{formatPaise(due)} due</span>}
        </div>
      )}
      {job.status === "cancelled" && (
        <div className="mt-2">
          <Badge tone="red">Cancelled</Badge>
          {job.cancel_reason && <p className="mt-1 text-sm text-gray-700">Reason: {job.cancel_reason}</p>}
        </div>
      )}

      {error && (
        <div className="mt-3">
          <Alert tone="error">{error}</Alert>
        </div>
      )}

      {job.status === "pending" && mode === "actions" && (
        <div className="mt-3 space-y-2">
          <Button size="lg" onClick={() => setMode("done")}>
            Job done ✓
          </Button>
          <div className="grid grid-cols-3 gap-2">
            <a href={`tel:+91${job.customer.phone}`} className={buttonClass("secondary", "", "sm")}>
              Call
            </a>
            <Link to={`/dashboard/jobs/${job.id}/edit`} className={buttonClass("secondary", "", "sm")}>
              Edit
            </Link>
            <Button size="sm" variant="secondary" onClick={() => setMode("cancel")}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {mode === "done" && (
        <div className="mt-3 rounded-xl border border-gray-300 p-3">
          {job.amount_paise === 0 ? (
            <>
              <p className="mb-2 text-base font-semibold">No charge for this job.</p>
              <div className="grid grid-cols-2 gap-2">
                <Button size="sm" onClick={() => finish(0)} disabled={busy}>
                  Mark done
                </Button>
                <Button size="sm" variant="secondary" onClick={back} disabled={busy}>
                  Back
                </Button>
              </div>
            </>
          ) : choice === null ? (
            <>
              <p className="mb-2 text-base font-semibold">Payment mila? (Did you get paid?)</p>
              <div className="space-y-2">
                <Button size="sm" onClick={() => setChoice("full")}>
                  Paid {formatPaise(job.amount_paise)}
                </Button>
                <div className="grid grid-cols-2 gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setChoice("part")}>
                    Part paid
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => finish(0)} disabled={busy}>
                    Not paid
                  </Button>
                </div>
                <Button size="sm" variant="secondary" onClick={back}>
                  Back
                </Button>
              </div>
            </>
          ) : (
            <form onSubmit={onPaid} noValidate>
              <p className="mb-2 text-base font-semibold">
                {choice === "full" ? `Paid ${formatPaise(job.amount_paise)}` : "Part paid"}
              </p>
              <MethodPicker value={method} onChange={setMethod} />
              {choice === "part" && (
                <TextField label="Amount received" prefix="₹" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
              )}
              <div className="grid grid-cols-2 gap-2">
                <Button size="sm" type="submit" disabled={busy}>
                  {busy ? "Saving…" : "Save"}
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setChoice(null)} disabled={busy}>
                  Back
                </Button>
              </div>
            </form>
          )}
        </div>
      )}

      {mode === "cancel" && (
        <form onSubmit={onCancel} noValidate className="mt-3 rounded-xl border border-gray-300 p-3">
          <TextArea
            label="Why cancel? (Kyun cancel?)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={200}
            rows={2}
            placeholder="e.g. Customer ghar par nahi tha"
          />
          <div className="grid grid-cols-2 gap-2">
            <Button size="sm" type="submit" disabled={busy}>
              {busy ? "Saving…" : "Cancel job"}
            </Button>
            <Button size="sm" variant="secondary" onClick={back} disabled={busy}>
              Back
            </Button>
          </div>
        </form>
      )}

      {job.status === "done" && due > 0 && mode === "actions" && (
        <Button
          size="sm"
          variant="secondary"
          className="mt-3"
          onClick={() => {
            setAmount(paiseToInput(due));
            setMode("pay");
          }}
        >
          Record payment
        </Button>
      )}

      {mode === "pay" && (
        <form onSubmit={onLaterPayment} noValidate className="mt-3 rounded-xl border border-gray-300 p-3">
          <MethodPicker value={method} onChange={setMethod} />
          <TextField label="Amount received" prefix="₹" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <div className="grid grid-cols-2 gap-2">
            <Button size="sm" type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save"}
            </Button>
            <Button size="sm" variant="secondary" onClick={back} disabled={busy}>
              Back
            </Button>
          </div>
        </form>
      )}
    </li>
  );
}
