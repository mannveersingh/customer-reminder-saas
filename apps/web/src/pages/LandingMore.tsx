import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { Phone, ServiceScreen, ShopScreen } from "../components/PhoneMock";
import { buttonClass } from "../components/ui";
import { APP_NAME, PLAN_PRICES, SUPPORT_EMAIL } from "../config";
import type { Plan } from "../lib/business"; // type only: this page loads no Supabase code
import { PLAN_FEATURES, PLAN_LIMITS, PLAN_NAMES } from "../lib/limits";
import { formatPaise } from "../lib/money";
import { demoWhatsappLink } from "../lib/site";

// The landing page below the first screen. Loaded after the hero (see Landing.tsx).
export default function LandingMore() {
  const { hash } = useLocation();
  // Links like /#pricing: this part loads after the page opens, so scroll once it's here.
  useEffect(() => {
    if (hash) document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView();
  }, [hash]);

  return (
    <>
      <Problems />
      <Steps />
      <Modes />
      <Features />
      <Pricing />
      <Faq />
      <LastCall />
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

const ICONS = {
  person: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 20c1-4 4-6 8-6s7 2 8 6",
  book: "M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3zM5 17a3 3 0 013-3h11M9 8h6",
  tool: "M14.5 5.5a4 4 0 00-5 5L4 16l4 4 5.5-5.5a4 4 0 005-5L16 12l-4-4z",
  link: "M10 14a4 4 0 006 0l3-3a4 4 0 00-6-6l-1 1M14 10a4 4 0 00-6 0l-3 3a4 4 0 006 6l1-1",
  bank: "M4 10l8-5 8 5zM6 10v7M10 10v7M14 10v7M18 10v7M4 20h16",
  check: "M12 21a9 9 0 100-18 9 9 0 000 18zM8 12l3 3 5-6",
  chat: "M4 20l1.5-4A8 8 0 1112 20a8 8 0 01-4-1zM9 11h6M9 14h4",
  team: "M9 11a3 3 0 100-6 3 3 0 000 6zM3 19c.5-3 3-5 6-5s5.5 2 6 5M16 5a3 3 0 010 6M17 14c2 .5 3.5 2 4 5",
  search: "M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l5 5",
  chart: "M4 20h16M7 16v-4M12 16V7M17 16v-7",
} as const;

function Icon({ name, className = "size-7" }: { name: keyof typeof ICONS; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONS[name]} />
    </svg>
  );
}

function Problems() {
  const rows: { icon: keyof typeof ICONS; pain: string; fix: string; text: string }[] = [
    { icon: "person", pain: "Customer bhool jaata hai", fix: "Reminder uske WhatsApp par", text: "Saaman khatam hone ke din aapko yaad dilate hain. Ek tap, message likha hua milta hai." },
    { icon: "book", pain: "Udhaar ka hisaab gadbad", fix: "Har customer ka khaata", text: "Kitna liya, kitna diya, kitna baaki. Purana udhaar khud upar aa jaata hai." },
    { icon: "tool", pain: "Service ki date nikal gayi", fix: "Agli service apne aap likhi", text: "AC, RO, inverter: service aur AMC ki date se pehle aapko pata chalta hai." },
  ];
  return (
    <Section id="kyun" title="Dukaan chalti hai. Customer chhoot jaata hai.">
      <ul className="divide-y divide-gray-200 border-y border-gray-200">
        {rows.map((r) => (
          <li key={r.pain} className="grid gap-x-10 gap-y-3 py-6 md:grid-cols-2 md:items-center">
            <p className="flex items-center gap-4 text-xl font-semibold text-gray-500">
              <Icon name={r.icon} className="size-9 text-gray-400" />
              {r.pain}
            </p>
            <div className="flex gap-4">
              <Icon name="check" className="mt-0.5 size-9 text-accent md:mt-1" />
              <div>
                <p className="text-xl font-bold text-gray-900">{r.fix}</p>
                <p className="mt-1 text-base text-gray-700">{r.text}</p>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Mode({ title, hint, points, label, children }: { title: string; hint: string; points: string[]; label: string; children: ReactNode }) {
  return (
    <article className="flex flex-col rounded-3xl border border-gray-200 bg-white p-5 sm:p-7">
      <h3 className="text-2xl font-bold">{title}</h3>
      <p className="mt-1 text-base text-gray-600">{hint}</p>
      <ul className="mt-5 mb-8 space-y-3">
        {points.map((point) => (
          <li key={point} className="flex gap-3 text-lg text-gray-800">
            <Icon name="check" className="mt-0.5 size-6 text-accent" />
            {point}
          </li>
        ))}
      </ul>
      <div role="img" aria-label={label} className="mt-auto">
        <Phone>{children}</Phone>
      </div>
    </article>
  );
}

function Modes() {
  const demo = demoWhatsappLink();
  return (
    <Section id="demo" title="Aapka kaam kaunsa hai?" hint="Ek chuno, ya dono. Neeche ke phone namoone hain.">
      <div className="grid gap-5 md:grid-cols-2">
        <Mode
          title="Dukaan mode"
          hint="Kirana, dairy, bakery, mithai, water jar"
          points={["Order link: rate, photo, veg mark ke saath", "Naye order ki list aur customer ka number", "Saaman khatam hone par reorder reminder", "UPI QR har order ke saath", "Udhaar aur payment ka khaata"]}
          label="Namoona: dukaan ka order page, atta, milk aur water jar ke saath"
        >
          <ShopScreen />
        </Mode>
        <Mode
          title="Service mode"
          hint="AC, RO, inverter, pest control, repair"
          points={["Har customer ki machine ka record", "Agli service ki date apne aap", "AMC khatam hone se 15 din pehle yaad", "Aaj ke jobs, ek list mein", "Kaam ka paisa aur baaki udhaar"]}
          label="Namoona: aaj ke jobs, AMC reminder aur udhaar, ek service business ke phone par"
        >
          <ServiceScreen />
        </Mode>
      </div>
      {demo && (
        <a href={demo} target="_blank" rel="noopener noreferrer" className={`${buttonClass("primary", "mx-auto mt-8 max-w-md", "lg")}`}>
          WhatsApp par demo dekho
        </a>
      )}
    </Section>
  );
}

// Only what the app does today. Add a line when a new feature is live.
function Features() {
  const items: [keyof typeof ICONS, string, string][] = [
    ["link", "Order link", "Ek link mein poori dukaan. Customer ko app download nahi karna."],
    ["bank", "UPI seedha bank mein", `Paisa ${APP_NAME} ke paas aata hi nahi. Customer se seedha aapko.`],
    ["check", "Payment apne aap verify", "Apna Razorpay jodo, to payment aate hi order Paid. Sirf UPI ID par UTR dekh kar aap verify karte ho."],
    ["chat", "WhatsApp reminder", "Message likha hua milta hai. Bhejna aapke haath mein, isliye spam nahi."],
    ["book", "Udhaar hisaab", "Kiska kitna baaki, kab se. Polite reminder ek tap mein."],
    ["team", "Staff ke login", "Manager aur staff ko alag login. UPI ID aur plan sirf malik ke paas. Lite aur Pro mein."],
    ["search", "Google par dukaan", "Aapka page Google ke liye taiyaar: naam, pata, timing. Chaho to band kar do."],
    ["chart", "Mahine ki report", "Bikri, sabse zyada bikne wala saaman, kitne customer wapas aaye."],
  ];
  return (
    <Section id="features" title="Sab ek jagah" hint="Alag alag app aur copy ki zaroorat nahi." tint>
      <ul className="grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
        {items.map(([icon, name, text]) => (
          <li key={name}>
            <Icon name={icon} className="size-8 text-accent" />
            <p className="mt-3 text-lg font-bold">{name}</p>
            <p className="mt-1 text-base text-gray-700">{text}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function LastCall() {
  return (
    <section className="bg-accent text-white">
      <div className="mx-auto max-w-5xl px-4 py-14 text-center md:py-20">
        <h2 className="text-3xl font-extrabold tracking-tight text-balance md:text-5xl">Aaj hi apni dukaan ka link banao.</h2>
        <p className="mt-3 text-lg">Free plan se shuru karo. Koi card nahi chahiye.</p>
        <Link
          to="/signup"
          className="mx-auto mt-7 flex min-h-14 max-w-xs items-center justify-center rounded-xl bg-white px-5 text-xl font-semibold text-accent-dark hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          Free shuru karo
        </Link>
      </div>
    </section>
  );
}

function Steps() {
  const steps: [string, string][] = [
    ["Link banao", "Free account banao, saaman aur rate daalo. Aapki dukaan ka link taiyaar."],
    ["WhatsApp par bhejo", "Apne customers, group ya status par. Order seedha aapki list mein."],
    ["Reminder se customer wapas", "Agli baar kab chahiye, hum yaad dilate hain. Ek tap mein message."],
  ];
  return (
    <Section id="kaise" title="Teen step. Bas." tint>
      <ol className="grid gap-8 md:grid-cols-3">
        {steps.map(([name, text], i) => (
          <li key={name} className="flex gap-4 md:block">
            <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-full bg-accent text-xl font-extrabold text-white">
              {i + 1}
            </span>
            <div className="md:mt-4">
              <h3 className="text-xl font-bold">
                <span className="sr-only">Step {i + 1}: </span>
                {name}
              </h3>
              <p className="mt-1 text-base text-gray-700">{text}</p>
            </div>
          </li>
        ))}
      </ol>
    </Section>
  );
}

type Period = "monthly" | "yearly";

const PLAN_LINES: Record<Plan, string> = {
  free: "Shuru karne ke liye",
  lite: "Zyada customers, unlimited orders",
  pro: "Bade business ke liye",
};

// Same size and focus ring as the app's buttons, with a green outline.
const OUTLINE_BUTTON =
  "flex min-h-12 w-full items-center justify-center rounded-xl border-2 border-accent bg-white px-5 text-center text-lg font-semibold text-accent-dark hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export function Pricing({ page = false }: { page?: boolean }) {
  const [period, setPeriod] = useState<Period>("monthly");
  return (
    <Section id="pricing" title={`${APP_NAME} pricing`} hint="Free se shuru karo. Zarurat ho tab upgrade karo." page={page}>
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
          Badhte business ke liye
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
    <Section id="faq" title="Sawal jawab (FAQ)" tint page={page}>
      <div className="space-y-3">
        {items.map(([q, a]) => (
          <details key={q} className="group rounded-2xl border border-gray-200 px-4 bg-white">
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
