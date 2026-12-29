import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CustomerPicker } from "../../components/CustomerPicker";
import { useToast } from "../../components/Toast";
import { Alert, Button, Heading, Loading, TextField } from "../../components/ui";
import { useCurrentBusiness } from "../../lib/business";
import { getCustomer, type Customer } from "../../lib/customers";
import { addDays, todayIST } from "../../lib/dates";
import { dbErrorMessage } from "../../lib/errors";
import { DUE_KINDS, type DueKind } from "../../lib/reminders";
import { supabase } from "../../lib/supabase";
import { useLoad } from "../../lib/useLoad";
import { dueSchema, fieldErrors, type FieldErrors } from "../../lib/validation";

// /dashboard/dues/new, optionally ?customer=<id> to start with that customer chosen.
export default function DueFormPage() {
  const { business } = useCurrentBusiness();
  const [params] = useSearchParams();
  const customerId = params.get("customer");
  const preset = useLoad(`due-customer:${customerId}`, () =>
    customerId ? getCustomer(business.id, customerId) : Promise.resolve(null),
  );
  if (preset.loading && !preset.data) return <Loading />;
  return <DueForm initialCustomer={preset.data ?? null} />;
}

const QUICK_DATES = [
  { label: "Today", days: 0 },
  { label: "Tomorrow", days: 1 },
  { label: "In 7 days", days: 7 },
  { label: "In 30 days", days: 30 },
];

function DueForm({ initialCustomer }: { initialCustomer: Customer | null }) {
  const toast = useToast();
  const { business } = useCurrentBusiness();
  const navigate = useNavigate();
  const today = todayIST();
  const kinds = (Object.keys(DUE_KINDS) as DueKind[]).filter((k) => DUE_KINDS[k].types.includes(business.type));
  const [customer, setCustomer] = useState<Customer | null>(initialCustomer);
  const [kind, setKind] = useState<DueKind | null>(null);
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState(today);
  const [amount, setAmount] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  function chooseKind(k: DueKind) {
    setKind(k);
    if (k === "payment" && title.trim() === "") setTitle(DUE_KINDS.payment.example);
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError("");
    const parsed = dueSchema.safeParse({
      customer_id: customer?.id ?? "",
      kind: kind ?? "",
      title,
      due_date: dueDate,
      amount_paise: kind === "payment" ? amount : "",
    });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});

    setBusy(true);
    const { error } = await supabase.from("due_items").insert({ business_id: business.id, ...parsed.data });
    setBusy(false);
    if (error) return setFormError(dbErrorMessage(error));
    toast("Due added.");
    navigate(initialCustomer ? `/dashboard/customers/${initialCustomer.id}` : "/dashboard/dues");
  }

  const info = kind ? DUE_KINDS[kind] : null;
  return (
    <>
      <Heading title="Reminder jodo" hint="Customer ko kab aur kis baat ki yaad dilani hai?" />
      {formError && <Alert tone="error">{formError}</Alert>}
      <form onSubmit={onSubmit} noValidate>
        <CustomerPicker businessId={business.id} value={customer} onChange={setCustomer} error={errors.customer_id} />

        <fieldset className="mb-5">
          <legend className="mb-1 text-base font-medium">Type</legend>
          <div className="grid grid-cols-2 gap-2">
            {kinds.map((k) => (
              <label
                key={k}
                className={`flex min-h-12 cursor-pointer items-center justify-center rounded-xl border-2 px-2 text-center text-base font-semibold has-focus-visible:ring-4 has-focus-visible:ring-accent/30 ${
                  kind === k ? "border-accent bg-accent-soft text-accent-dark" : "border-gray-200"
                }`}
              >
                <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => chooseKind(k)} className="sr-only" />
                {DUE_KINDS[k].label}
              </label>
            ))}
          </div>
          {errors.kind && <p className="mt-1 text-sm font-medium text-red-700">{errors.kind}</p>}
        </fieldset>

        <TextField
          label={info?.titleLabel ?? "What for"}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={info ? `e.g. ${info.example}` : ""}
          maxLength={200}
          hint="Ye WhatsApp message mein jayega."
          error={errors.title}
        />

        {kind === "payment" && (
          <TextField
            label="Amount (optional)"
            prefix="₹"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="500"
            hint="Message mein amount dikhega."
            error={errors.amount_paise}
          />
        )}

        <TextField
          label="Kis din?"
          type="date"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
          error={errors.due_date}
        />
        <div className="-mt-3 mb-6 grid grid-cols-2 gap-2">
          {QUICK_DATES.map((q) => (
            <Button key={q.label} size="sm" variant="secondary" onClick={() => setDueDate(addDays(today, q.days))}>
              {q.label}
            </Button>
          ))}
        </div>

        <Button type="submit" disabled={busy}>
          {busy ? "Save ho raha hai…" : "Save due"}
        </Button>
      </form>
    </>
  );
}
