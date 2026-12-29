import { useEffect, useState } from "react";
import { publicLink, type BusinessType, type Plan } from "../lib/business";
import { PLAN_NAMES } from "../lib/plans";
import { supabase } from "../lib/supabase";
import { cleanSlugInput, slugSchema } from "../lib/validation";
import { Button, TextField } from "./ui";

const TYPES: { value: BusinessType; title: string; line: string; examples: string }[] = [
  { value: "shop", title: "Shop", line: "Dukaan se saaman bechte ho", examples: "Kirana, dairy, bakery, sweets, water jar" },
  {
    value: "service",
    title: "Service",
    line: "Customer ke ghar jaakar service ya repair",
    examples: "AC, RO, inverter, pest control, appliance repair",
  },
  {
    value: "both",
    title: "Both",
    line: "Saaman bhi bechte ho aur service bhi",
    examples: "RO shop with service, AC shop with repair",
  },
];

export function TypePicker({ value, onChange }: { value: BusinessType | null; onChange: (type: BusinessType) => void }) {
  return (
    <fieldset className="mb-5">
      <legend className="sr-only">Business type</legend>
      <div className="space-y-3">
        {TYPES.map((t) => {
          const selected = value === t.value;
          return (
            <label
              key={t.value}
              className={`flex cursor-pointer items-start gap-4 rounded-2xl border-2 p-4 has-focus-visible:ring-4 has-focus-visible:ring-accent/30 ${
                selected ? "border-accent bg-accent-soft" : "border-gray-200"
              }`}
            >
              <input
                type="radio"
                name="business-type"
                value={t.value}
                checked={selected}
                onChange={() => onChange(t.value)}
                className="sr-only"
              />
              <span className="flex-1">
                <span className="block text-xl font-bold">{t.title}</span>
                <span className="mt-1 block text-base text-gray-800">{t.line}</span>
                <span className="mt-1 block text-sm text-gray-600">e.g. {t.examples}</span>
              </span>
              <span
                aria-hidden="true"
                className={`mt-1 h-6 w-6 shrink-0 rounded-full border-2 ${selected ? "border-[7px] border-accent" : "border-gray-300"}`}
              />
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export const SLUG_TAKEN = "Pehle se liya hua hai. Apne area ya sheher ka naam jod kar dekho.";
const SLUG_BLOCKED = "Ye naam nahi le sakte. Koi aur likho.";

type SlugStatus =
  | { state: "empty" | "current" | "checking" | "available" | "taken" | "blocked" | "error" }
  | { state: "invalid"; message: string };

// slug_check() in 0010_staff_links.sql. The database checks again when the link is saved.
const ANSWERS: Record<string, "current" | "available" | "taken"> = { ok: "available", yours: "current", taken: "taken" };

// Checks the rules right away and, after a short pause in typing, whether the link is free.
export function useSlugCheck(slug: string, currentSlug?: string): SlugStatus {
  const parsed = slugSchema.safeParse(slug);
  const shouldCheck = parsed.success && slug !== currentSlug;
  const [result, setResult] = useState<{ slug: string; state: "current" | "available" | "taken" | "blocked" | "error" } | null>(null);

  useEffect(() => {
    if (!shouldCheck) return;
    let ignore = false;
    const timer = setTimeout(async () => {
      const { data, error } = await supabase.rpc("slug_check", { p_slug: slug });
      if (!ignore) setResult({ slug, state: error ? "error" : (ANSWERS[data as string] ?? "blocked") });
    }, 400);
    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [slug, shouldCheck]);

  if (slug === "") return { state: "empty" };
  if (slug === currentSlug) return { state: "current" }; // also an older, longer link
  if (!parsed.success) return { state: "invalid", message: parsed.error.issues[0].message };
  if (result?.slug !== slug) return { state: "checking" };
  return { state: result.state };
}

// Why this link can't be used, or undefined.
export function slugProblem(status: SlugStatus): string | undefined {
  if (status.state === "invalid") return status.message;
  if (status.state === "taken") return SLUG_TAKEN;
  if (status.state === "blocked") return SLUG_BLOCKED;
}

const STATUS_TEXT: Partial<Record<SlugStatus["state"], { text: string; className: string }>> = {
  checking: { text: "Dekh rahe hain…", className: "text-gray-600" },
  available: { text: "✓ Ye naam mil sakta hai", className: "font-semibold text-accent" },
  current: { text: "Ye abhi aapka link hai", className: "text-gray-600" },
  error: { text: "Abhi check nahi hua. Aap aage badh sakte ho.", className: "text-gray-600" },
};

type SlugFieldProps = {
  value: string;
  onChange: (slug: string) => void;
  status: SlugStatus;
  error?: string;
  note?: string;
};

export function SlugField({ value, onChange, status, error, note }: SlugFieldProps) {
  const shown = STATUS_TEXT[status.state];
  return (
    <TextField
      label="Aapka link"
      value={value}
      onChange={(e) => onChange(cleanSlugInput(e.target.value))}
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      maxLength={30}
      error={error || slugProblem(status)}
      hint={
        <>
          <span className="block break-all">{publicLink(value || "your-link")}</span>
          <span aria-live="polite" className={`block ${shown?.className ?? ""}`}>
            {shown?.text}
          </span>
          <span className="block">Chhote English akshar, number aur hyphen (-). 3 se 30 akshar.</span>
          {note && <span className="block">{note}</span>}
        </>
      }
    />
  );
}

// what: the thing being copied, e.g. "link" or "UPI ID".
export function CopyLink({ url, what = "link" }: { url: string; what?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setState("copied");
      setTimeout(() => setState("idle"), 2000);
    } catch {
      setState("failed"); // clipboard blocked: the link is still on screen
    }
  }

  return (
    <div className="mb-4 rounded-xl border border-gray-200 bg-gray-50 p-4">
      <p className="mb-3 text-lg font-semibold break-all">{url}</p>
      <Button variant="secondary" onClick={copy}>
        {state === "copied" ? "Copy ho gaya ✓" : `${what === "link" ? "Link" : what} copy karo`}
      </Button>
      {state === "failed" && <p className="mt-2 text-sm text-gray-700">Copy nahi hua. {what} ko daba kar rakho aur copy karo.</p>}
    </div>
  );
}

function formatDate(iso: string) {
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(new Date(iso));
}

export function PlanInfo({ plan, expiresAt }: { plan: Plan; expiresAt: string | null }) {
  const expired = plan !== "free" && expiresAt !== null && new Date(expiresAt).getTime() < Date.now();
  let detail: string;
  if (plan === "free") detail = "No expiry.";
  else if (!expiresAt) detail = "No expiry date.";
  else if (expired) detail = `Expired on ${formatDate(expiresAt)}. Free plan limits apply until you renew. Your data is safe.`;
  else detail = `Valid till ${formatDate(expiresAt)}.`;

  return (
    <div>
      <p className="text-xl font-bold">
        {PLAN_NAMES[plan]} plan{expired ? " (expired)" : ""}
      </p>
      <p className="mt-1 text-base text-gray-700">{detail}</p>
    </div>
  );
}
