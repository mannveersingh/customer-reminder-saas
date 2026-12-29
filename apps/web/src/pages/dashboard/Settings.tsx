import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { AdminLink } from "../../components/AdminLink";
import { CopyLink, PlanInfo, SLUG_TAKEN, SlugField, slugProblem, TypePicker, useSlugCheck } from "../../components/BusinessFields";
import { useConfirm } from "../../components/Confirm";
import { useToast } from "../../components/Toast";
import { Alert, Button, Card, Heading, TextField } from "../../components/ui";
import { OWN_DOMAINS_LIVE } from "../../config";
import { hasShop, publicLink, updateBusiness, useBusiness, useCurrentBusiness, type Business } from "../../lib/business";
import { dbErrorMessage } from "../../lib/errors";
import { addDays, dayOf, formatDay, todayIST } from "../../lib/dates";
import { SECTIONS, sectionsFor } from "../../lib/sections";
import { businessDetailsSchema, fieldErrors, slugSchema, type FieldErrors } from "../../lib/validation";

type Props = { business: Business; onSaved: (business: Business) => void };

const PAGES = [
  ["/dashboard/settings/profile", "Dukaan ka page sajao", "Photo, rang, timing, pata, social links. Saath mein preview."],
  ["/dashboard/settings/share", "Link aur QR poster", "WhatsApp par link bhejo, counter ke liye poster banao."],
  ...(OWN_DOMAINS_LIVE ? [["/dashboard/settings/domain", "Apna domain", "www.aapkidukaan.com par aapka page. Pro plan mein."] as const] : []),
  ["/dashboard/settings/payment", "Payment connect karo", "Customer UPI ya card se turant pay kare."],
  ["/dashboard/settings/messages", "WhatsApp messages", "Reminder aur order ke message apne shabdon mein."],
  ["/dashboard/settings/staff", "Staff", "Kaam wale logon ko login do. Paisa aur plan aapke paas rahega."],
  ["/dashboard/settings/activity", "Kisne kya kiya", "Rate, order aur payment ke badlav ka hisaab."],
] as const;

export function BackToSettings() {
  const { isOwner } = useCurrentBusiness();
  return (
    <Link to={isOwner ? "/dashboard/settings" : "/dashboard"} className="mb-3 inline-block py-3 text-base font-medium text-accent print:hidden">
      ‹ {isOwner ? "Settings" : "Today"}
    </Link>
  );
}

export default function Settings() {
  const { business, setBusiness } = useCurrentBusiness();
  const { userId } = useBusiness();
  return (
    <>
      <Heading title="Settings" hint={SECTIONS.settings.hint} />
      <ul className="mb-6 divide-y divide-gray-200 overflow-hidden rounded-2xl border border-gray-200">
        {PAGES.map(([path, label, hint]) => (
          <li key={path}>
            <Link to={path} className="flex min-h-16 items-center justify-between gap-3 px-4 py-2 hover:bg-gray-50">
              <span>
                <span className="block text-lg font-semibold">{label}</span>
                <span className="block text-base text-gray-600">{hint}</span>
              </span>
              <span aria-hidden="true" className="text-2xl text-gray-400">
                ›
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <OpenToggle business={business} onSaved={setBusiness} />
      <DetailsForm business={business} onSaved={setBusiness} />
      <LinkSection business={business} onSaved={setBusiness} />
      <Card title="Plan">
        <PlanInfo plan={business.plan} expiresAt={business.plan_expires_at} />
        <Link to="/dashboard/plans" className="mt-2 inline-block py-2 text-base font-medium text-accent underline">
          See plans
        </Link>
      </Card>
      <AdminLink userId={userId} />
    </>
  );
}

// Saves as soon as it is tapped, like a light switch.
function OpenToggle({ business, onSaved }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const open = business.is_open;

  async function toggle() {
    setBusy(true);
    setError("");
    const { business: saved, error } = await updateBusiness(business.id, { is_open: !open });
    setBusy(false);
    if (error || !saved) return setError(error ? dbErrorMessage(error) : "Save nahi hua. Phir try karo.");
    onSaved(saved);
  }

  return (
    <Card title="Dukaan khuli ya band">
      <button
        type="button"
        role="switch"
        aria-checked={open}
        onClick={toggle}
        disabled={busy}
        className="flex min-h-14 w-full items-center justify-between gap-4 rounded-xl border border-gray-300 px-4 text-left disabled:opacity-50"
      >
        <span className="text-lg font-semibold">{open ? "Khuli hai" : "Band hai"}</span>
        <span className={`relative h-8 w-14 shrink-0 rounded-full ${open ? "bg-accent" : "bg-gray-300"}`}>
          <span className={`absolute top-1 h-6 w-6 rounded-full bg-white ${open ? "left-7" : "left-1"}`} />
        </span>
      </button>
      <p className="mt-2 text-sm text-gray-600">
        {open
          ? "Customer aapka page dekh kar order kar sakte hain."
          : "Aapke page par “Band hai” dikhta hai. Naye order nahi aayenge."}
      </p>
      {error && (
        <div className="mt-3">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
    </Card>
  );
}

function DetailsForm({ business, onSaved }: Props) {
  const [values, setValues] = useState({
    name: business.name,
    type: business.type,
    city: business.city ?? "",
    whatsapp_number: business.whatsapp_number ?? "",
    upi_id: business.upi_id ?? "",
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  // Sections the new type would hide, e.g. "Products, Orders" when switching to Service.
  const hidden = sectionsFor(business.type)
    .filter((s) => !s.types.includes(values.type))
    .map((s) => s.label);

  function update<K extends keyof typeof values>(field: K, value: (typeof values)[K]) {
    setValues((v) => ({ ...v, [field]: value }));
    setMessage(null);
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage(null);
    const parsed = businessDetailsSchema.safeParse(values);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});

    setBusy(true);
    const { business: saved, error } = await updateBusiness(business.id, parsed.data);
    setBusy(false);
    if (error || !saved) return setMessage(error ? dbErrorMessage(error) : "Save nahi hua. Phir try karo.");
    onSaved(saved);
    toast("Saved.");
  }

  return (
    <Card title="Business ki jaankari">
      <form onSubmit={onSubmit} noValidate>
        <TextField
          label="Business name"
          value={values.name}
          onChange={(e) => update("name", e.target.value)}
          maxLength={100}
          error={errors.name}
        />
        <p className="mb-2 text-base font-medium">Business type</p>
        <TypePicker value={values.type} onChange={(t) => update("type", t)} />
        {hidden.length > 0 && (
          <Alert tone="warning">{hidden.join(" and ")} will be hidden from the menu. Nothing is deleted.</Alert>
        )}
        <TextField
          label="City"
          value={values.city}
          onChange={(e) => update("city", e.target.value)}
          maxLength={100}
          error={errors.city}
        />
        <TextField
          label="WhatsApp number"
          prefix="+91"
          type="tel"
          inputMode="tel"
          value={values.whatsapp_number}
          onChange={(e) => update("whatsapp_number", e.target.value)}
          error={errors.whatsapp_number}
        />
        <TextField
          label={hasShop(values.type) ? "UPI ID (recommended)" : "UPI ID (optional)"}
          value={values.upi_id}
          onChange={(e) => update("upi_id", e.target.value)}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="yourname@okhdfcbank"
          error={errors.upi_id}
        />
        {message && <Alert tone="error">{message}</Alert>}
        <Button type="submit" disabled={busy}>
          {busy ? "Save ho raha hai…" : "Save karo"}
        </Button>
      </form>
    </Card>
  );
}

// The link can be changed once in 30 days, and old links open the new one (0010_staff_links.sql).
function LinkSection({ business, onSaved }: Props) {
  const [editing, setEditing] = useState(false);
  const [slug, setSlug] = useState(business.slug);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const confirm = useConfirm();
  const toast = useToast();
  const status = useSlugCheck(slug, business.slug);
  const nextChange = business.slug_changed_at && addDays(dayOf(business.slug_changed_at), 30);
  const canChange = !business.slug_changed_at || Date.parse(business.slug_changed_at) + 30 * 86_400_000 <= Date.now();

  function cancel() {
    setEditing(false);
    setSlug(business.slug);
    setError("");
    setFormError("");
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError("");
    const parsed = slugSchema.safeParse(slug);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    if (slug === business.slug) return setError("Ye abhi aapka link hai.");
    const problem = slugProblem(status);
    if (problem) return setError(problem);
    setError("");
    const ok = await confirm({
      title: "Link badal dein?",
      message: (
        <>
          Naya link: <strong className="break-all">{publicLink(slug)}</strong>. Purana link 90 din tak chalega, naya link sabko bhej do.
          Iske baad 30 din tak link nahi badlega.
        </>
      ),
      confirmLabel: "Haan, link badlo",
    });
    if (!ok) return;

    setBusy(true);
    const { business: saved, error } = await updateBusiness(business.id, { slug });
    setBusy(false);
    if (error?.code === "23505") return setError(SLUG_TAKEN);
    if (error || !saved) return setFormError(error ? dbErrorMessage(error) : "Save nahi hua. Phir try karo.");
    onSaved(saved);
    setEditing(false);
    toast("Link badal gaya. Naya link sabko bhej do.");
  }

  return (
    <Card title="Aapka link">
      <CopyLink url={publicLink(business.slug)} />
      {!canChange && (
        <p className="text-base text-gray-700">
          Link mahine mein ek hi baar badal sakte ho. Ab {formatDay(nextChange!, todayIST())} ke baad badal sakte ho. Purana link bhi abhi chalta hai.
        </p>
      )}
      {canChange && !editing && (
        <Button variant="secondary" onClick={() => setEditing(true)}>Link badlo</Button>
      )}
      {canChange && editing && (
        <form onSubmit={onSubmit} noValidate>
          <Alert tone="warning">
            <strong>Purana link 90 din tak chalega, naya link sabko bhej do.</strong> Link mahine mein ek hi baar badal sakte ho.
          </Alert>
          {formError && <Alert tone="error">{formError}</Alert>}
          <SlugField value={slug} onChange={setSlug} status={status} error={error} />
          <div className="flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={cancel}>
              Cancel
            </Button>
            <Button type="submit" className="flex-[2]" disabled={busy}>
              {busy ? "Save ho raha hai…" : "Link badlo"}
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
