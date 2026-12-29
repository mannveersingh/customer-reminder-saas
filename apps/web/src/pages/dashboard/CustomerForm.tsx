import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useConfirm } from "../../components/Confirm";
import { useToast } from "../../components/Toast";
import { Alert, Button, Heading, Loading, PageError, TextArea, TextField } from "../../components/ui";
import { useCurrentBusiness } from "../../lib/business";
import { CUSTOMER_COLUMNS, customerByPhone, getCustomer, type Customer } from "../../lib/customers";
import { dbErrorMessage } from "../../lib/errors";
import { supabase } from "../../lib/supabase";
import { useLoad } from "../../lib/useLoad";
import { customerSchema, fieldErrors, type FieldErrors } from "../../lib/validation";

// /dashboard/customers/new and /dashboard/customers/:id/edit
export default function CustomerFormPage() {
  const { id } = useParams();
  const { business } = useCurrentBusiness();
  const existing = useLoad(`customer:${business.id}:${id ?? "new"}`, () =>
    id ? getCustomer(business.id, id) : Promise.resolve(null),
  );

  if (existing.loading && !existing.data) return <Loading />;
  if (existing.error) return <PageError message={existing.error} onRetry={existing.reload} />;
  if (id && !existing.data) return <NotFound />;
  return <CustomerForm key={id ?? "new"} businessId={business.id} customer={existing.data ?? null} />;
}

function NotFound() {
  return (
    <>
      <Heading title="Customer nahi mila" hint="Ye customer nahi mila." />
      <Link to="/dashboard/customers" className="font-medium text-accent underline">
        Customers par jao
      </Link>
    </>
  );
}

function CustomerForm({ businessId, customer }: { businessId: string; customer: Customer | null }) {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const toast = useToast();
  const [values, setValues] = useState({
    name: customer?.name ?? "",
    phone: customer?.phone ?? "",
    address: customer?.address ?? "",
    notes: customer?.notes ?? "",
    opt_out_reminders: customer?.opt_out_reminders ?? false,
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<ReactNode>(null);
  const [busy, setBusy] = useState(false);

  function update<K extends keyof typeof values>(field: K, value: (typeof values)[K]) {
    setValues((v) => ({ ...v, [field]: value }));
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    const parsed = customerSchema.safeParse(values);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});

    setBusy(true);
    const query = customer
      ? supabase.from("customers").update(parsed.data).eq("business_id", businessId).eq("id", customer.id)
      : supabase.from("customers").insert({ business_id: businessId, ...parsed.data });
    const { data, error } = await query.select(CUSTOMER_COLUMNS).single();
    setBusy(false);

    if (error?.code === "23505") {
      const other = await customerByPhone(businessId, parsed.data.phone);
      setErrors({ phone: "This number is already saved." });
      return setFormError(
        other ? (
          <>
            This phone number is already saved for{" "}
            <Link to={`/dashboard/customers/${other.id}`} className="font-semibold underline">
              {other.name}
            </Link>
            .
          </>
        ) : (
          "This phone number is already saved for another customer."
        ),
      );
    }
    if (error || !data) return setFormError(error ? dbErrorMessage(error) : "Save nahi hua. Phir try karo.");
    toast(customer ? "Customer saved." : "Customer added.");
    navigate(`/dashboard/customers/${(data as Customer).id}`, { replace: !customer });
  }

  async function onDelete() {
    if (!customer) return;
    const ok = await confirm({
      title: `Delete ${customer.name}?`,
      message: "Their reminders, jobs and machines will be deleted too. This cannot be undone.",
      confirmLabel: "Haan, delete karo",
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    const { error } = await supabase.from("customers").delete().eq("business_id", businessId).eq("id", customer.id);
    setBusy(false);
    if (error?.code === "23503") {
      return setFormError(
        "This customer has payments recorded, so they can't be deleted. To stop reminders, tick 'Opted out' instead.",
      );
    }
    if (error) return setFormError(dbErrorMessage(error));
    toast(`${customer.name} deleted.`);
    navigate("/dashboard/customers", { replace: true });
  }

  return (
    <>
      <Heading
        title={customer ? "Customer badlo" : "Customer jodo"}
        hint={customer ? "Customer ki details badlo." : "Naya customer jodo."}
      />
      {formError && <Alert tone="error">{formError}</Alert>}
      <form onSubmit={onSubmit} noValidate>
        <TextField
          label="Name"
          value={values.name}
          onChange={(e) => update("name", e.target.value)}
          maxLength={100}
          autoComplete="off"
          error={errors.name}
        />
        <TextField
          label="Mobile number"
          prefix="+91"
          type="tel"
          inputMode="tel"
          value={values.phone}
          onChange={(e) => update("phone", e.target.value)}
          autoComplete="off"
          hint="WhatsApp reminders isi number par jayenge."
          error={errors.phone}
        />
        <TextArea
          label="Address (optional)"
          value={values.address}
          onChange={(e) => update("address", e.target.value)}
          maxLength={500}
          error={errors.address}
        />
        <TextArea
          label="Notes (optional)"
          value={values.notes}
          onChange={(e) => update("notes", e.target.value)}
          maxLength={1000}
          hint="e.g. Ghar ka landmark, pasand ka brand"
          error={errors.notes}
        />
        <label className="mb-6 flex cursor-pointer items-start gap-3 rounded-xl border border-gray-300 p-4">
          <input
            type="checkbox"
            checked={values.opt_out_reminders}
            onChange={(e) => update("opt_out_reminders", e.target.checked)}
            className="mt-1 h-6 w-6 shrink-0 accent-accent"
          />
          <span>
            <span className="block text-lg font-semibold">Reminder band (STOP)</span>
            <span className="block text-sm text-gray-600">
              Customer ne STOP bola ho to tick karo. Unhe koi WhatsApp reminder nahi jayega.
            </span>
          </span>
        </label>
        <Button type="submit" disabled={busy}>
          {busy ? "Save ho raha hai…" : customer ? "Save karo" : "Customer jodo"}
        </Button>
      </form>
      {customer && (
        <button
          type="button"
          onClick={onDelete}
          disabled={busy}
          className="mt-8 min-h-12 w-full rounded-xl text-base font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
        >
          Delete customer
        </button>
      )}
    </>
  );
}
