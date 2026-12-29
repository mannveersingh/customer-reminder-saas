import { useState, type FormEvent } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { AdminLink } from "../components/AdminLink";
import { CopyLink, SLUG_TAKEN, SlugField, slugProblem, TypePicker, useSlugCheck } from "../components/BusinessFields";
import { LoadError, LogoutButton } from "../components/Session";
import { Alert, Button, buttonClass, Heading, Loading, Screen, TextField } from "../components/ui";
import { BUSINESS_COLUMNS, hasShop, publicLink, useBusiness, type Business, type BusinessType } from "../lib/business";
import { dbErrorMessage } from "../lib/errors";
import { supabase } from "../lib/supabase";
import { fieldErrors, newBusinessSchema, slugify, type FieldErrors } from "../lib/validation";

const EMPTY_DRAFT = { name: "", city: "", whatsapp_number: "", upi_id: "", slug: "", slugEdited: false };
type Draft = typeof EMPTY_DRAFT;

export default function Onboarding() {
  const { userId, status, business, shops, openShop, reload } = useBusiness();
  const [params] = useSearchParams();
  const [created, setCreated] = useState<Business | null>(null);
  const [type, setType] = useState<BusinessType | null>(null);
  const [step, setStep] = useState<1 | 2>(1);
  // Kept here so the details survive going Back to change the type.
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);

  if (created) return <DoneStep business={created} />;
  if (status === "loading") return <Loading />;
  if (status === "error") return <LoadError onRetry={reload} />;
  // One shop of their own per login. Someone who works in a shop comes here only by the button.
  const owns = shops.some((s) => s.role === "owner");
  if (business && (owns || !params.has("new"))) return <Navigate to="/dashboard" replace />;
  const paused = shops.filter((s) => !s.active);

  return (
    <Screen action={<LogoutButton />}>
      {/* An admin may have no business of their own. */}
      <AdminLink userId={userId} className="mb-6" />
      {paused.length > 0 && (
        <Alert tone="warning">
          {paused.map((s) => s.name).join(", ")} mein aapka access abhi band hai, kyunki dukaan ke plan mein staff ki jagah nahi hai. Owner se baat karo.
        </Alert>
      )}
      <StepLabel step={step} />
      {step === 1 || !type ? (
        <>
          <Heading title="Aapka kaam kaisa hai?" hint="Koi ek chuno." />
          <TypePicker value={type} onChange={setType} />
          <Button onClick={() => setStep(2)} disabled={!type}>
            Next
          </Button>
        </>
      ) : (
        <DetailsStep
          type={type}
          userId={userId}
          draft={draft}
          setDraft={setDraft}
          onBack={() => setStep(1)}
          onCreated={(b) => {
            setCreated(b);
            openShop(b.id);
          }}
        />
      )}
    </Screen>
  );
}

function StepLabel({ step }: { step: 1 | 2 | 3 }) {
  return <p className="mb-2 text-sm font-semibold text-gray-600">Step {step} of 3</p>;
}

type DetailsProps = {
  type: BusinessType;
  userId: string;
  draft: Draft;
  setDraft: (update: (d: Draft) => Draft) => void;
  onBack: () => void;
  onCreated: (business: Business) => void;
};

function DetailsStep({ type, userId, draft, setDraft, onBack, onCreated }: DetailsProps) {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const slugStatus = useSlugCheck(draft.slug);
  const shop = hasShop(type);

  function update(field: "name" | "city" | "whatsapp_number" | "upi_id", value: string) {
    setDraft((d) => ({
      ...d,
      [field]: value,
      // The link follows the name until the user edits the link by hand.
      ...(field === "name" && !d.slugEdited ? { slug: slugify(value) } : {}),
    }));
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError("");
    const parsed = newBusinessSchema.safeParse({ ...draft, type }); // Zod drops slugEdited
    const errs = parsed.success ? {} : fieldErrors(parsed.error);
    if (!errs.slug) errs.slug = slugProblem(slugStatus) ?? "";
    setErrors(errs);
    if (!parsed.success || errs.slug) return;

    setBusy(true);
    // No plan here: owners can't write that column, so every new business starts on "free".
    const { data, error } = await supabase
      .from("businesses")
      .insert({ owner_id: userId, ...parsed.data })
      .select(BUSINESS_COLUMNS)
      .single();
    setBusy(false);
    if (error) {
      if (error.code === "23505") return setErrors({ slug: SLUG_TAKEN });
      return setFormError(dbErrorMessage(error));
    }
    onCreated(data as unknown as Business);
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <Heading title="Business ki jaankari" hint="Ye details aapke customers ko dikhengi." />
      {formError && <Alert tone="error">{formError}</Alert>}
      <TextField
        label="Business name"
        value={draft.name}
        onChange={(e) => update("name", e.target.value)}
        autoComplete="organization"
        maxLength={100}
        error={errors.name}
      />
      <TextField
        label="City"
        value={draft.city}
        onChange={(e) => update("city", e.target.value)}
        autoComplete="address-level2"
        maxLength={100}
        error={errors.city}
      />
      <TextField
        label="WhatsApp number"
        prefix="+91"
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        value={draft.whatsapp_number}
        onChange={(e) => update("whatsapp_number", e.target.value)}
        hint="Orders aur messages isi number par aayenge."
        error={errors.whatsapp_number}
      />
      <TextField
        label={shop ? "UPI ID (recommended)" : "UPI ID (optional)"}
        value={draft.upi_id}
        onChange={(e) => update("upi_id", e.target.value)}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        placeholder="yourname@okhdfcbank"
        hint={shop ? "Customers QR scan karke seedha aapko pay kar sakenge." : "Customers ko payment ke liye dikhega."}
        error={errors.upi_id}
      />
      <SlugField
        value={draft.slug}
        onChange={(slug) => setDraft((d) => ({ ...d, slug, slugEdited: true }))}
        status={slugStatus}
        error={errors.slug}
        note="Baad mein mahine mein ek baar badal sakte ho."
      />
      <div className="flex gap-3">
        <Button variant="secondary" className="flex-1" onClick={onBack}>
          Back
        </Button>
        <Button type="submit" className="flex-[2]" disabled={busy}>
          {busy ? "Save ho raha hai…" : "Create business"}
        </Button>
      </div>
    </form>
  );
}

const NEXT_STEPS: Record<BusinessType, string[]> = {
  shop: ["Add your products and prices.", "Share your shop link on WhatsApp.", "Add your regular customers."],
  service: [
    "Add your customers and their machines (AC, RO and more).",
    "Set service and AMC reminders.",
    "Keep track of jobs and payments.",
  ],
  both: [
    "Add your products and prices.",
    "Add your customers and their machines.",
    "Share your shop link on WhatsApp.",
  ],
};

function DoneStep({ business }: { business: Business }) {
  return (
    <Screen>
      <StepLabel step={3} />
      <Heading title="Ho gaya!" hint={`${business.name} ka account ban gaya.`} />
      {hasShop(business.type) && (
        <section className="mb-6">
          <h2 className="text-lg font-bold">Aapki dukaan ka link</h2>
          <p className="mb-3 text-base text-gray-600">Ye link customers ko WhatsApp par bhejo.</p>
          <CopyLink url={publicLink(business.slug)} />
        </section>
      )}
      <h2 className="mb-2 text-lg font-bold">Ab ye karo</h2>
      <ol className="mb-8 list-decimal space-y-2 pl-6 text-base">
        {NEXT_STEPS[business.type].map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <Link to="/dashboard" className={buttonClass()}>
        Dashboard kholo
      </Link>
    </Screen>
  );
}
