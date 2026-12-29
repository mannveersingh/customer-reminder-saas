import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { CustomerPicker } from "../../components/CustomerPicker";
import { useToast } from "../../components/Toast";
import { Alert, Button, Heading, Loading, PageError, TextArea, TextField } from "../../components/ui";
import { assetLabel, customerAssets } from "../../lib/assets";
import { useCurrentBusiness } from "../../lib/business";
import { getCustomer, type Customer } from "../../lib/customers";
import { addDays, todayIST } from "../../lib/dates";
import { dbErrorMessage } from "../../lib/errors";
import { getJob, type Job } from "../../lib/jobs";
import { paiseToInput } from "../../lib/money";
import { supabase } from "../../lib/supabase";
import { useLoad } from "../../lib/useLoad";
import { fieldErrors, formatPhone, jobSchema, type FieldErrors } from "../../lib/validation";

type Who = Pick<Customer, "id" | "name" | "phone">;

// /dashboard/jobs/new (optionally ?customer=<id>&asset=<id>) and /dashboard/jobs/:id/edit
export default function JobFormPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { business } = useCurrentBusiness();
  const customerId = params.get("customer");
  const loaded = useLoad(`job-form:${business.id}:${id ?? ""}:${customerId ?? ""}`, async () => {
    if (id) return { job: await getJob(business.id, id), customer: null };
    return { job: null, customer: customerId ? await getCustomer(business.id, customerId) : null };
  });

  if (loaded.loading && !loaded.data) return <Loading />;
  if (loaded.error) return <PageError message={loaded.error} onRetry={loaded.reload} />;
  if (id && (!loaded.data?.job || loaded.data.job.status !== "pending")) {
    return (
      <>
        <Heading title="Job nahi mila" hint="Ye job nahi mili, ya ho chuki hai." />
        <Link to="/dashboard/jobs" className="font-medium text-accent underline">
          Jobs par jao
        </Link>
      </>
    );
  }
  return (
    <JobForm
      key={id ?? "new"}
      job={loaded.data?.job ?? null}
      initialCustomer={loaded.data?.job?.customer ?? loaded.data?.customer ?? null}
      initialAssetId={loaded.data?.job?.asset?.id ?? params.get("asset")}
    />
  );
}

function JobForm({ job, initialCustomer, initialAssetId }: { job: Job | null; initialCustomer: Who | null; initialAssetId: string | null }) {
  const { business } = useCurrentBusiness();
  const navigate = useNavigate();
  const toast = useToast();
  const today = todayIST();
  const [customer, setCustomer] = useState<Who | null>(initialCustomer);
  const [values, setValues] = useState({
    asset_id: initialAssetId ?? "",
    title: job?.title ?? "",
    scheduled_on: job?.scheduled_on ?? today,
    amount: job && job.amount_paise > 0 ? paiseToInput(job.amount_paise) : "",
    note: job?.note ?? "",
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [prefilled, setPrefilled] = useState(false);
  const assets = useLoad(`job-assets:${customer?.id ?? ""}`, () =>
    customer ? customerAssets(business.id, customer.id) : Promise.resolve([]),
  );

  function update(field: keyof typeof values, value: string) {
    setValues((v) => ({ ...v, [field]: value }));
    setErrors((e) => ({ ...e, [field === "amount" ? "amount_paise" : field]: "" }));
  }

  // Picking a machine fills in a title like "Voltas AC service", unless one was typed.
  function chooseAsset(id: string) {
    const asset = assets.data?.find((a) => a.id === id);
    setValues((v) => {
      const auto = assets.data?.some((a) => v.title === `${assetLabel(a)} service`) || v.title.trim() === "";
      return { ...v, asset_id: id, title: asset && auto ? `${assetLabel(asset)} service` : v.title };
    });
  }

  // Coming from a service reminder: fill in the title once, when the machines have loaded.
  if (!job && !prefilled && initialAssetId && assets.data) {
    setPrefilled(true);
    const asset = assets.data.find((a) => a.id === initialAssetId);
    if (asset && values.title === "") setValues((v) => ({ ...v, title: `${assetLabel(asset)} service` }));
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError("");
    const parsed = jobSchema.safeParse({ ...values, customer_id: customer?.id ?? "", amount_paise: values.amount });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});

    setBusy(true);
    const { customer_id, ...rest } = parsed.data;
    const { error } = job
      ? await supabase.from("jobs").update(rest).eq("business_id", business.id).eq("id", job.id).eq("status", "pending")
      : await supabase.from("jobs").insert({ business_id: business.id, customer_id, ...rest });
    setBusy(false);
    if (error) return setFormError(dbErrorMessage(error));
    toast(job ? "Job saved." : "Job added.");
    navigate(parsed.data.scheduled_on > today ? "/dashboard/jobs?tab=upcoming" : "/dashboard/jobs");
  }

  return (
    <>
      <Link to="/dashboard/jobs" className="mb-3 inline-block py-2 text-base font-medium text-accent">
        ‹ Jobs
      </Link>
      <Heading title={job ? "Job badlo" : "Job jodo"} hint="Kis customer ka kaam, kab aur kitne ka?" />
      {formError && <Alert tone="error">{formError}</Alert>}
      <form onSubmit={onSubmit} noValidate>
        {job ? (
          <div className="mb-5">
            <p className="mb-1 text-base font-medium">Customer</p>
            <p className="rounded-xl border border-gray-200 bg-gray-50 p-3 text-lg font-semibold">
              {job.customer.name} <span className="text-base font-normal text-gray-600">{formatPhone(job.customer.phone)}</span>
            </p>
          </div>
        ) : (
          <CustomerPicker
            businessId={business.id}
            value={customer}
            onChange={(c) => {
              setCustomer(c);
              setValues((v) => ({ ...v, asset_id: "" }));
            }}
            error={errors.customer_id}
          />
        )}

        {customer && (assets.data?.length ?? 0) > 0 && (
          <fieldset className="mb-5">
            <legend className="mb-1 text-base font-medium">Machine (optional)</legend>
            <div className="grid grid-cols-2 gap-2">
              {[{ id: "", label: "No machine" }, ...(assets.data ?? []).map((a) => ({ id: a.id, label: assetLabel(a) }))].map((o) => (
                <label
                  key={o.id || "none"}
                  className={`flex min-h-12 cursor-pointer items-center justify-center rounded-xl border-2 px-2 text-center text-base font-semibold break-words has-focus-visible:ring-4 has-focus-visible:ring-accent/30 ${
                    values.asset_id === o.id ? "border-accent bg-accent-soft text-accent-dark" : "border-gray-200"
                  }`}
                >
                  <input type="radio" name="asset" checked={values.asset_id === o.id} onChange={() => chooseAsset(o.id)} className="sr-only" />
                  {o.label}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <TextField
          label="Kya kaam hai?"
          value={values.title}
          onChange={(e) => update("title", e.target.value)}
          maxLength={200}
          placeholder="e.g. AC service, RO filter change"
          error={errors.title}
        />
        <TextField
          label="Date"
          type="date"
          value={values.scheduled_on}
          onChange={(e) => update("scheduled_on", e.target.value)}
          error={errors.scheduled_on}
        />
        <div className="-mt-3 mb-5 grid grid-cols-2 gap-2">
          <Button size="sm" variant="secondary" onClick={() => update("scheduled_on", today)}>
            Today
          </Button>
          <Button size="sm" variant="secondary" onClick={() => update("scheduled_on", addDays(today, 1))}>
            Tomorrow
          </Button>
        </div>
        <TextField
          label="Amount (optional)"
          prefix="₹"
          inputMode="decimal"
          value={values.amount}
          onChange={(e) => update("amount", e.target.value)}
          placeholder="600"
          hint="Khaali chhodo agar free hai (jaise AMC visit)."
          error={errors.amount_paise}
        />
        <TextArea
          label="Note for technician (optional)"
          value={values.note}
          onChange={(e) => update("note", e.target.value)}
          maxLength={500}
          rows={2}
          placeholder="e.g. Raju jayega, 11 baje, gas le jana"
          error={errors.note}
        />
        <Button type="submit" disabled={busy}>
          {busy ? "Save ho raha hai…" : job ? "Save karo" : "Save job"}
        </Button>
      </form>
    </>
  );
}
