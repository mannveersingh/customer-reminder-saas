import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { buttonClass } from "../components/ui";
import { APP_NAME, PLAN_PRICES, SUPPORT_EMAIL } from "../config";
import type { Plan } from "../lib/business"; // type only: this page loads no Supabase code
import { PLAN_FEATURES, PLAN_LIMITS, PLAN_NAMES } from "../lib/limits";
import { formatPaise } from "../lib/money";

// The landing page below the first screen. Loaded after the hero (see Landing.tsx).
// The pictures are drawn with CSS: no image files to download.
export default function LandingMore() {
  const { hash } = useLocation();
  // Links like /#pricing: this part loads after the page opens, so scroll once it's here.
  useEffect(() => {
    if (hash) document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView();
  }, [hash]);

  return (
    <>
      <ModeSection
        id="dukaan"
        title="Dukaan ke liye"
        hint="Kirana, dairy, bakery, sweets, water jar"
        benefits={[
          ["Apna order link", "Menu aur rate ek link mein. Customer phone se order bhejta hai, aapko list mil jaati hai."],
          ["Reorder reminder", "Atta, doodh, water jar khatam hone se pehle customer ko yaad dilao."],
          ["Udhaar hisaab", "Kis customer ka kitna baaki hai, sab likha hua. Ek tap mein polite reminder."],
          ["UPI aur card payment", "Order ke saath aapka UPI QR, ya apna Razorpay jodo. Paisa seedha aapke account mein."],
        ]}
        mock={<ShopMock />}
      />
      <ModeSection
        id="service"
        title="Service walon ke liye"
        hint="AC, RO, inverter, pest control, appliance repair"
        benefits={[
          ["Machine ka record", "Har customer ki machine: brand, model, kab lagi, kab service hui."],
          ["Service due reminder", "Agli service ki date apne aap. Time par customer ko WhatsApp."],
          ["AMC renewal", "AMC khatam hone se 15 din pehle yaad. Renewal haath se na jaye."],
          ["Aaj ke jobs", "Aaj kahan jaana hai, kitna payment mila, kitna baaki."],
        ]}
        mock={<ServiceMock />}
        flip
      />
      <Steps />
      <Pricing />
      <Faq />
    </>
  );
}

// `page`: the section is a page of its own (/pricing, /faq), so its title is the page's h1.
type SectionProps = { id: string; title: string; hint?: string; children: ReactNode; tint?: boolean; page?: boolean };

function Section({ id, title, hint, children, tint = false, page = false }: SectionProps) {
  const Title = page ? "h1" : "h2";
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={tint ? "bg-gray-50" : ""}>
      <div className="mx-auto max-w-5xl px-4 py-12 md:py-16">
        <Title id={`${id}-title`} className="text-3xl font-bold tracking-tight">
          {title}
        </Title>
        {hint && <p className="mt-2 text-lg text-gray-600">{hint}</p>}
        <div className="mt-8">{children}</div>
      </div>
    </section>
  );
}

type ModeProps = { id: string; title: string; hint: string; benefits: [string, string][]; mock: ReactNode; flip?: boolean };

function ModeSection({ id, title, hint, benefits, mock, flip = false }: ModeProps) {
  return (
    <Section id={id} title={title} hint={hint} tint={flip}>
      <div className="grid items-center gap-10 md:grid-cols-2">
        <ul className={`space-y-5 ${flip ? "md:order-2" : ""}`}>
          {benefits.map(([name, text]) => (
            <li key={name} className="flex gap-3">
              <span aria-hidden="true" className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-base font-bold text-white">
                ✓
              </span>
              <span>
                <span className="block text-lg font-semibold">{name}</span>
                <span className="block text-base text-gray-700">{text}</span>
              </span>
            </li>
          ))}
        </ul>
        {mock}
      </div>
    </Section>
  );
}

// A phone drawn with CSS. Screen readers get the label; the drawing itself is hidden from them.
function Phone({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="img" aria-label={label} className="mx-auto w-full max-w-72 rounded-[2rem] border-[10px] border-gray-900 bg-white shadow-xl">
      <div aria-hidden="true" className="overflow-hidden rounded-[1.4rem] pb-2">
        <div className="mx-auto mt-1 mb-2 h-1.5 w-16 rounded-full bg-gray-200" />
        {children}
      </div>
    </div>
  );
}

function ShopMock() {
  const items: [string, string, number][] = [
    ["Atta 5 kg", "₹250", 1],
    ["Milk 1 litre", "₹64", 2],
    ["Water jar 20 L", "₹40", 0],
  ];
  return (
    <Phone label="Example: a shop's order page on a phone, with atta, milk and a water jar in the list">
      <div className="border-b border-gray-200 px-3 pb-2">
        <p className="text-sm font-bold">Sharma Kirana</p>
        <p className="text-xs text-gray-500">Pune · Khula hai</p>
      </div>
      <ul className="divide-y divide-gray-100 text-sm">
        {items.map(([name, price, qty]) => (
          <li key={name} className="flex items-center justify-between gap-2 px-3 py-2.5">
            <span>
              <span className="block font-medium">{name}</span>
              <span className="block text-xs text-gray-500">{price}</span>
            </span>
            {qty > 0 ? (
              <span className="flex items-center gap-2 rounded-full border border-accent px-2 py-0.5 text-xs font-bold text-accent">
                <span>−</span>
                {qty}
                <span>+</span>
              </span>
            ) : (
              <span className="flex size-7 items-center justify-center rounded-full bg-accent text-base font-bold text-white">+</span>
            )}
          </li>
        ))}
      </ul>
      <div className="mx-3 mt-2 rounded-xl bg-accent px-3 py-2.5 text-center text-sm font-semibold text-white">3 items · ₹378 · Order bhejo</div>
    </Phone>
  );
}

function ServiceMock() {
  return (
    <Phone label="Example: today's jobs and reminders for an AC and RO service business">
      <p className="px-3 pb-2 text-sm font-bold">Aaj ke kaam</p>
      <div className="space-y-2 px-3 text-sm">
        <div className="rounded-xl border border-gray-200 p-2.5">
          <div className="flex items-start justify-between gap-2">
            <span className="font-semibold">RO service</span>
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900">Aaj</span>
          </div>
          <p className="text-xs text-gray-500">Priya Nair · 11:00 am</p>
          <div className="mt-2 rounded-lg bg-accent py-1.5 text-center text-xs font-semibold text-white">Job done</div>
        </div>
        <div className="rounded-xl border border-gray-200 p-2.5">
          <span className="font-semibold">AC ka AMC: 5 Jan ko khatam</span>
          <p className="text-xs text-gray-500">Vikas Patil · Voltas 1.5 ton</p>
          <div className="mt-2 rounded-lg bg-accent py-1.5 text-center text-xs font-semibold text-white">WhatsApp reminder</div>
        </div>
        <div className="flex items-center justify-between rounded-xl border border-gray-200 p-2.5">
          <span>
            <span className="block font-semibold">Ramesh Kumar</span>
            <span className="block text-xs text-gray-500">Udhaar baaki</span>
          </span>
          <span className="font-bold text-red-700">₹1,250</span>
        </div>
      </div>
    </Phone>
  );
}

function Steps() {
  const steps: [string, string][] = [
    ["Free account banao", "Email se ek minute mein. Dukaan, service ya dono chuno."],
    ["Customers daalo", "Ek-ek karke, ya Excel / Google Sheets se CSV import. Products ya machines bhi."],
    ["Reminder bhejo", "Ek tap: WhatsApp khulta hai, message likha hua milta hai. Bhejna aapke haath mein."],
  ];
  return (
    <Section id="kaise" title="Kaise kaam karta hai" hint="Teen step. Koi training nahi chahiye.">
      <ol className="grid gap-4 md:grid-cols-3">
        {steps.map(([name, text], i) => (
          <li key={name} className="rounded-2xl border border-gray-200 p-5">
            <span aria-hidden="true" className="flex size-10 items-center justify-center rounded-full bg-accent-soft text-lg font-bold text-accent-dark">
              {i + 1}
            </span>
            <p className="mt-3 text-lg font-semibold">
              <span className="sr-only">Step {i + 1}: </span>
              {name}
            </p>
            <p className="mt-1 text-base text-gray-700">{text}</p>
          </li>
        ))}
      </ol>
    </Section>
  );
}

type Period = "monthly" | "yearly";

const PLAN_LINES: Record<Plan, string> = {
  free: "Shuru karne ke liye",
  lite: "Badhte business ke liye",
  pro: "Bade business ke liye",
};

// Same size and focus ring as the app's buttons, with a green outline.
const OUTLINE_BUTTON =
  "flex min-h-12 w-full items-center justify-center rounded-xl border-2 border-accent bg-white px-5 text-center text-lg font-semibold text-accent-dark hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export function Pricing({ page = false }: { page?: boolean }) {
  const [period, setPeriod] = useState<Period>("monthly");
  return (
    <Section id="pricing" title={`${APP_NAME} pricing`} hint="Free se shuru karo. Zarurat ho tab upgrade karo." tint page={page}>
      <div role="group" aria-label="Price: monthly ya yearly" className="mx-auto flex w-fit rounded-full border border-gray-300 bg-white p-1 shadow-sm">
        {(["monthly", "yearly"] as const).map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={period === p}
            onClick={() => setPeriod(p)}
            className={`flex min-h-11 items-center gap-2 rounded-full px-3 text-base sm:px-5 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              period === p ? "bg-accent text-white" : "text-gray-800 hover:bg-gray-100"
            }`}
          >
            {p === "monthly" ? "Monthly" : "Yearly"}
            {p === "yearly" && <span className="rounded-full bg-accent-soft px-2 py-0.5 text-sm font-bold whitespace-nowrap text-accent-dark">2 mahine free</span>}
          </button>
        ))}
      </div>
      <ul className="mt-10 grid gap-6 md:grid-cols-3">
        {PLAN_LIMITS.map(({ plan }) => (
          <PlanCard key={plan} plan={plan} period={period} />
        ))}
      </ul>
      <p className="mt-8 text-center text-base font-medium text-gray-800">
        Koi card nahi chahiye. Free plan hamesha free hai. Plan khatam ho to bhi data safe rehta hai.
      </p>
    </Section>
  );
}

function PlanCard({ plan, period }: { plan: Plan; period: Period }) {
  const popular = plan === "lite";
  const prices = plan === "free" ? null : PLAN_PRICES[plan];
  return (
    <li
      className={`flex flex-col overflow-hidden rounded-2xl bg-white ${
        popular ? "border-2 border-accent shadow-xl md:-translate-y-3" : "border border-gray-200 shadow-sm"
      }`}
    >
      {popular && (
        <p className="bg-accent px-4 py-2 text-center text-base font-bold text-white">
          <span aria-hidden="true">★ </span>Sabse popular
        </p>
      )}
      <div className="flex flex-1 flex-col p-6">
        <p className="text-2xl font-bold">{PLAN_NAMES[plan]}</p>
        <p className="text-base text-gray-600">{PLAN_LINES[plan]}</p>
        <p className="mt-5 flex flex-wrap items-baseline gap-x-1">
          <span className="text-4xl font-extrabold tracking-tight text-gray-900">{formatPaise(prices ? prices[period] : 0)}</span>
          {prices && <span className="text-lg font-medium text-gray-600">/ {period === "monthly" ? "month" : "year"}</span>}
        </p>
        <p className="mt-1 text-base text-gray-700">
          {!prices
            ? "Hamesha free"
            : period === "monthly"
              ? `ya ${formatPaise(prices.yearly)} / year — 2 mahine free`
              : `2 mahine free · ya ${formatPaise(prices.monthly)} / month`}
        </p>
        <ul className="mt-6 space-y-3">
          {PLAN_FEATURES[plan].map((feature) => (
            <li key={feature} className="flex gap-3 text-base text-gray-800">
              <span aria-hidden="true" className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-bold text-accent">
                ✓
              </span>
              {feature}
            </li>
          ))}
        </ul>
        <div className="mt-auto pt-8">
          <Link to="/signup" className={popular ? buttonClass("primary") : OUTLINE_BUTTON}>
            {PLAN_NAMES[plan]} shuru karo
          </Link>
        </div>
      </div>
    </li>
  );
}

export function Faq({ page = false }: { page?: boolean }) {
  const items: [string, ReactNode][] = [
    [
      "Data safe hai?",
      <>
        Haan. Har business sirf apna data dekh sakta hai, ye database ke rules se pakka hai. Aapke customers ka data aapka hai: hum
        use kabhi bechte ya kisi ko dete nahi. Account aur data delete karwana ho to{" "}
        <a href={`mailto:${SUPPORT_EMAIL}`} className="font-medium break-words text-accent underline">
          {SUPPORT_EMAIL}
        </a>{" "}
        par likho. Details: <Link to="/privacy" className="font-medium text-accent underline">Privacy Policy</Link>.
      </>,
    ],
    [
      "Customer ko spam jayega?",
      `Nahi. ${APP_NAME} khud koi WhatsApp message nahi bhejta. Reminder button aapke phone mein WhatsApp kholta hai, message likha hua hota hai, aur bhejna ya na bhejna aapke haath mein hai. Reminder sirf aapke apne customers ko jaata hai. Jo customer mana kar de (opt-out), uske liye WhatsApp button dikhta hi nahi.`,
    ],
    [
      "Phone se chalega?",
      "Haan, sasta Android phone bhi chalega, iPhone aur computer bhi. Chrome mein login karo aur chaho to ek tap mein app install karo: icon home screen par aa jaata hai, Play Store ki zaroorat nahi. Bade buttons, kam data.",
    ],
    [
      "Payment kaise?",
      `Free plan ke liye kuch nahi dena. Lite ya Pro ke liye app ke Plans page par UPI se pay karo aur UTR number bhejo; check karke 24 ghante ke andar plan chalu ho jaata hai. Aapke customers aapko seedha UPI, cash ya aapke apne Razorpay account mein dete hain. ${APP_NAME} sirf hisaab rakhta hai, paisa beech mein nahi aata.`,
    ],
  ];
  return (
    <Section id="faq" title="Sawal jawab (FAQ)" page={page}>
      <div className="space-y-3">
        {items.map(([q, a]) => (
          <details key={q} className="group rounded-2xl border border-gray-200 px-4 open:bg-gray-50">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 text-lg font-semibold [&::-webkit-details-marker]:hidden">
              {q}
              <span aria-hidden="true" className="text-2xl text-accent transition-transform group-open:rotate-45">
                +
              </span>
            </summary>
            <p className="pb-4 text-base text-gray-700">{a}</p>
          </details>
        ))}
      </div>
    </Section>
  );
}
