import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CustomerPicker } from "../../components/CustomerPicker";
import { useToast } from "../../components/Toast";
import { Alert, Button, Heading, Loading, TextField } from "../../components/ui";
import { useCurrentBusiness } from "../../lib/business";
import { getCustomer, type Customer } from "../../lib/customers";
import { todayIST } from "../../lib/dates";
import { formatPaise } from "../../lib/money";
import { dbErrorMessage } from "../../lib/errors";
import { supabase } from "../../lib/supabase";
import { useLoad } from "../../lib/useLoad";
import { fieldErrors, paymentSchema, type FieldErrors } from "../../lib/validation";

const METHODS = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "other", label: "Other" },
] as const;

const BACK_TO: Record<string, string | undefined> = {
  payments: "/dashboard/payments",
  udhaar: "/dashboard/payments?tab=udhaar",
};

// /dashboard/payments/new, optionally ?customer=<id>
export default function PaymentFormPage() {
  const { business } = useCurrentBusiness();
  const [params] = useSearchParams();
  const customerId = params.get("customer");
  const preset = useLoad(`pay-customer:${customerId}`, () =>
    customerId ? getCustomer(business.id, customerId) : Promise.resolve(null),
  );
  if (preset.loading && !preset.data) return <Loading />;
  // ?back=payments or ?back=udhaar: return to the Payments page afterwards.
  const back = BACK_TO[params.get("back") ?? ""];
  return <PaymentForm initialCustomer={preset.data ?? null} back={back} />;
}

function PaymentForm({ initialCustomer, back }: { initialCustomer: Customer | null; back?: string }) {
  const { business } = useCurrentBusiness();
  const navigate = useNavigate();
  const toast = useToast();
  const today = todayIST();
  const [customer, setCustomer] = useState<Customer | null>(initialCustomer);
  const [values, setValues] = useState({ amount: "", method: "", paid_on: today, note: "" });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  function update(field: keyof typeof values, value: string) {
    setValues((v) => ({ ...v, [field]: value }));
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError("");
    const parsed = paymentSchema.safeParse({
      customer_id: customer?.id ?? "",
      amount_paise: values.amount,
      method: values.method,
      paid_on: values.paid_on,
      note: values.note,
    });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});

    setBusy(true);
    const { error } = await supabase.from("payments").insert({ business_id: business.id, ...parsed.data });
    setBusy(false);
    if (error) return setFormError(dbErrorMessage(error));
    toast(`${formatPaise(parsed.data.amount_paise)} from ${customer?.name ?? "the customer"} saved.`);
    navigate(back ?? `/dashboard/customers/${parsed.data.customer_id}`);
  }

  return (
    <>
      <Heading title="Payment likho" hint="Customer se mila payment yahan likho." />
      {formError && <Alert tone="error">{formError}</Alert>}
      <form onSubmit={onSubmit} noValidate>
        <CustomerPicker businessId={business.id} value={customer} onChange={setCustomer} error={errors.customer_id} />
        <TextField
          label="Kitna mila?"
          prefix="₹"
          inputMode="decimal"
          value={values.amount}
          onChange={(e) => update("amount", e.target.value)}
          placeholder="500"
          error={errors.amount_paise}
        />
        <fieldset className="mb-5">
          <legend className="mb-1 text-base font-medium">Paid by</legend>
          <div className="grid grid-cols-3 gap-2">
            {METHODS.map((m) => (
              <label
                key={m.value}
                className={`flex min-h-12 cursor-pointer items-center justify-center rounded-xl border-2 text-base font-semibold has-focus-visible:ring-4 has-focus-visible:ring-accent/30 ${
                  values.method === m.value ? "border-accent bg-accent-soft text-accent-dark" : "border-gray-200"
                }`}
              >
                <input
                  type="radio"
                  name="method"
                  value={m.value}
                  checked={values.method === m.value}
                  onChange={() => update("method", m.value)}
                  className="sr-only"
                />
                {m.label}
              </label>
            ))}
          </div>
          {errors.method && <p className="mt-1 text-sm font-medium text-red-700">{errors.method}</p>}
        </fieldset>
        <TextField
          label="Date"
          type="date"
          max={today}
          value={values.paid_on}
          onChange={(e) => update("paid_on", e.target.value)}
          error={errors.paid_on}
        />
        <TextField
          label="Note (optional)"
          value={values.note}
          onChange={(e) => update("note", e.target.value)}
          maxLength={500}
          placeholder="e.g. December ka udhaar"
          error={errors.note}
        />
        <Button type="submit" disabled={busy}>
          {busy ? "Save ho raha hai…" : "Save payment"}
        </Button>
      </form>
    </>
  );
}
