import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useConfirm } from "../../components/Confirm";
import { useToast } from "../../components/Toast";
import { Alert, Button, Heading, Loading, PageError, TextField } from "../../components/ui";
import { amcReminderDay, ASSET_COLUMNS, ASSET_TYPES, firstServiceDue, getAsset, type Asset } from "../../lib/assets";
import { useCurrentBusiness } from "../../lib/business";
import { getCustomer, type Customer } from "../../lib/customers";
import { dueLabel, formatDay, todayIST } from "../../lib/dates";
import { dbErrorMessage } from "../../lib/errors";
import { supabase } from "../../lib/supabase";
import { useLoad } from "../../lib/useLoad";
import { assetSchema, fieldErrors, type FieldErrors } from "../../lib/validation";

const INTERVALS = [
  { days: 90, label: "3 months" },
  { days: 180, label: "6 months" },
  { days: 365, label: "1 year" },
];

// /dashboard/customers/:id/machines/new and /dashboard/machines/:assetId
export default function AssetFormPage() {
  const { id, assetId } = useParams();
  const { business } = useCurrentBusiness();
  const loaded = useLoad(`asset-form:${business.id}:${id ?? ""}:${assetId ?? ""}`, async () => {
    const asset = assetId ? await getAsset(business.id, assetId) : null;
    const customerId = asset?.customer_id ?? id;
    return { asset, customer: customerId ? await getCustomer(business.id, customerId) : null };
  });

  if (loaded.loading && !loaded.data) return <Loading />;
  if (loaded.error) return <PageError message={loaded.error} onRetry={loaded.reload} />;
  if (!loaded.data?.customer || (assetId && !loaded.data.asset)) {
    return (
      <>
        <Heading title="Nahi mila" hint="Ye machine ya customer nahi mila." />
        <Link to="/dashboard/customers" className="font-medium text-accent underline">
          Customers par jao
        </Link>
      </>
    );
  }
  return <AssetForm key={assetId ?? "new"} customer={loaded.data.customer} asset={loaded.data.asset} />;
}

function AssetForm({ customer, asset }: { customer: Customer; asset: Asset | null }) {
  const confirm = useConfirm();
  const toast = useToast();
  const { business } = useCurrentBusiness();
  const navigate = useNavigate();
  const today = todayIST();
  const known = !asset || ASSET_TYPES.includes(asset.type);
  const [kind, setKind] = useState(asset ? (known ? asset.type : "Other") : "");
  const [otherType, setOtherType] = useState(asset && !known ? asset.type : "");
  const [values, setValues] = useState({
    brand: asset?.brand ?? "",
    model: asset?.model ?? "",
    installed_on: asset?.installed_on ?? "",
    last_service_on: asset?.last_service_on ?? "",
    service_interval_days: asset?.service_interval_days ? String(asset.service_interval_days) : "",
    amc_expires_on: asset?.amc_expires_on ?? "",
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  function update(field: keyof typeof values, value: string) {
    setValues((v) => ({ ...v, [field]: value }));
    setErrors((e) => ({ ...e, [field]: "" }));
  }

  const parsed = assetSchema.safeParse({ ...values, type: kind === "Other" ? otherType.trim() || "Other" : kind });
  // Show the dates the reminders will get, when this save changes them.
  const scheduleChanged =
    !asset ||
    values.installed_on !== (asset.installed_on ?? "") ||
    values.last_service_on !== (asset.last_service_on ?? "") ||
    values.service_interval_days !== (asset.service_interval_days ? String(asset.service_interval_days) : "");
  const nextService = parsed.success && scheduleChanged ? firstServiceDue(parsed.data, today) : null;
  const amcReminder = parsed.success && values.amc_expires_on !== (asset?.amc_expires_on ?? "") ? amcReminderDay(parsed.data.amc_expires_on) : null;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError("");
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    setBusy(true);
    const { error } = asset
      ? await supabase.from("assets").update(parsed.data).eq("business_id", business.id).eq("id", asset.id).select(ASSET_COLUMNS).single()
      : await supabase
          .from("assets")
          .insert({ business_id: business.id, customer_id: customer.id, ...parsed.data })
          .select(ASSET_COLUMNS)
          .single();
    setBusy(false);
    if (error) return setFormError(dbErrorMessage(error));
    toast(asset ? "Machine saved." : "Machine added.");
    navigate(`/dashboard/customers/${customer.id}`);
  }

  async function onDelete() {
    if (!asset) return;
    const ok = await confirm({
      title: "Delete this machine?",
      message: "Its reminders will be deleted too. Past jobs are kept.",
      confirmLabel: "Haan, delete karo",
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    const { error } = await supabase.from("assets").delete().eq("business_id", business.id).eq("id", asset.id);
    setBusy(false);
    if (error) return setFormError(dbErrorMessage(error));
    toast("Machine deleted.");
    navigate(`/dashboard/customers/${customer.id}`, { replace: true });
  }

  return (
    <>
      <Link to={`/dashboard/customers/${customer.id}`} className="mb-3 inline-block py-2 text-base font-medium text-accent">
        ‹ {customer.name}
      </Link>
      <Heading title={asset ? "Machine badlo" : "Machine jodo"} hint="Customer ki machine aur service kitne din mein hoti hai." />
      {formError && <Alert tone="error">{formError}</Alert>}
      <form onSubmit={onSubmit} noValidate>
        <fieldset className="mb-5">
          <legend className="mb-1 text-base font-medium">Machine</legend>
          <div className="grid grid-cols-2 gap-2">
            {ASSET_TYPES.map((t) => (
              <label
                key={t}
                className={`flex min-h-12 cursor-pointer items-center justify-center rounded-xl border-2 px-2 text-center text-base font-semibold has-focus-visible:ring-4 has-focus-visible:ring-accent/30 ${
                  kind === t ? "border-accent bg-accent-soft text-accent-dark" : "border-gray-200"
                }`}
              >
                <input type="radio" name="type" checked={kind === t} onChange={() => setKind(t)} className="sr-only" />
                {t}
              </label>
            ))}
          </div>
          {errors.type && <p className="mt-1 text-sm font-medium text-red-700">{errors.type}</p>}
        </fieldset>
        {kind === "Other" && (
          <TextField label="Which machine? (optional)" value={otherType} onChange={(e) => setOtherType(e.target.value)} maxLength={50} placeholder="e.g. Geyser, Inverter" />
        )}

        <TextField label="Brand (optional)" value={values.brand} onChange={(e) => update("brand", e.target.value)} maxLength={100} placeholder="e.g. Voltas, Kent" error={errors.brand} />
        <TextField label="Model (optional)" value={values.model} onChange={(e) => update("model", e.target.value)} maxLength={100} placeholder="e.g. 1.5 ton split" error={errors.model} />
        <TextField label="Installed on (optional)" type="date" max={today} value={values.installed_on} onChange={(e) => update("installed_on", e.target.value)} error={errors.installed_on} />
        <TextField
          label="Last service (optional)"
          type="date"
          max={today}
          value={values.last_service_on}
          onChange={(e) => update("last_service_on", e.target.value)}
          hint="Pichhli service kab hui thi."
          error={errors.last_service_on}
        />

        <TextField
          label="Service every (days, optional)"
          inputMode="numeric"
          value={values.service_interval_days}
          onChange={(e) => update("service_interval_days", e.target.value)}
          placeholder="90"
          error={errors.service_interval_days}
        />
        <div className="-mt-3 mb-5 grid grid-cols-3 gap-2">
          {INTERVALS.map((i) => (
            <Button key={i.days} size="sm" variant={values.service_interval_days === String(i.days) ? "primary" : "secondary"} onClick={() => update("service_interval_days", String(i.days))}>
              {i.label}
            </Button>
          ))}
        </div>

        <TextField
          label="AMC ends on (optional)"
          type="date"
          value={values.amc_expires_on}
          onChange={(e) => update("amc_expires_on", e.target.value)}
          hint="AMC khatam hone se 15 din pehle reminder banega."
          error={errors.amc_expires_on}
        />

        {(nextService || amcReminder) && (
          <Alert>
            {nextService && (
              <span className="block">
                Next service reminder: <strong>{formatDay(nextService, today)}</strong> ({dueLabel(nextService, today)})
              </span>
            )}
            {amcReminder && (
              <span className="block">
                AMC reminder: <strong>{formatDay(amcReminder, today)}</strong> ({dueLabel(amcReminder, today)})
              </span>
            )}
          </Alert>
        )}

        <Button type="submit" disabled={busy}>
          {busy ? "Save ho raha hai…" : asset ? "Save karo" : "Machine jodo"}
        </Button>
      </form>
      {asset && (
        <button
          type="button"
          onClick={onDelete}
          disabled={busy}
          className="mt-8 min-h-12 w-full rounded-xl text-base font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
        >
          Delete machine
        </button>
      )}
    </>
  );
}
