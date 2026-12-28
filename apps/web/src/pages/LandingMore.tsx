import { useEffect, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { buttonClass } from "../components/ui";
import { CONTACT_EMAIL, PLAN_PRICES } from "../config";
import { PLAN_LIMITS, PLAN_NAMES } from "../lib/limits";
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
          ["UPI QR", "Order ke saath aapka UPI QR. Paisa seedha aapke account mein."],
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

function Section({ id, title, hint, children, tint = false }: { id: string; title: string; hint?: string; children: ReactNode; tint?: boolean }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={tint ? "bg-gray-50" : ""}>
      <div className="mx-auto max-w-5xl px-4 py-12 md:py-16">
        <h2 id={`${id}-title`} className="text-3xl font-bold tracking-tight">
          {title}
        </h2>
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

function limitText(n: number | null, what: string) {
  return n === null ? `Unlimited ${what}` : `${n} ${what}`;
}

function Pricing() {
  return (
    <Section id="pricing" title="Pricing" hint="Free se shuru karo. Zarurat ho tab upgrade karo." tint>
      <ul className="grid gap-4 md:grid-cols-3">
        {PLAN_LIMITS.map((l) => (
          <li key={l.plan} className="rounded-2xl border-2 border-gray-200 bg-white p-5">
            <p className="text-2xl font-bold">{PLAN_NAMES[l.plan]}</p>
            {l.plan === "free" ? (
              <p className="mt-1 text-xl font-semibold">₹0</p>
            ) : (
              <p className="mt-1 text-xl font-semibold">
                {formatPaise(PLAN_PRICES[l.plan].monthly)} / month
                <span className="block text-base font-normal text-gray-600">ya {formatPaise(PLAN_PRICES[l.plan].yearly)} / year</span>
              </p>
            )}
            <ul className="mt-3 space-y-1 text-base text-gray-700">
              <li>{limitText(l.customers, "customers")}</li>
              <li>{limitText(l.products, "products")}</li>
              <li>{l.ordersPerMonth === null ? "Unlimited online orders" : `${l.ordersPerMonth} online orders a month`}</li>
              <li>WhatsApp reminders, udhaar aur payments</li>
            </ul>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-base text-gray-700">
        Lite aur Pro: app ke andar UPI se pay karo, check karke 24 ghante ke andar plan chalu. Plan khatam ho jaye to Free limits lagu
        hoti hain, data safe rehta hai.
      </p>
      <Link to="/signup" className={buttonClass("primary", "mt-6 md:max-w-sm", "lg")}>
        Free shuru karo
      </Link>
    </Section>
  );
}

function Faq() {
  const items: [string, ReactNode][] = [
    [
      "Data safe hai?",
      <>
        Haan. Har business sirf apna data dekh sakta hai, ye database ke rules se pakka hai. Aapke customers ka data aapka hai: hum
        use kabhi bechte ya kisi ko dete nahi. Account aur data delete karwana ho to{" "}
        <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium break-words text-accent underline">
          {CONTACT_EMAIL}
        </a>{" "}
        par likho. Details: <Link to="/privacy" className="font-medium text-accent underline">Privacy Policy</Link>.
      </>,
    ],
    [
      "Customer ko spam jayega?",
      "Nahi. App khud koi message nahi bhejta. Reminder button aapke phone mein WhatsApp kholta hai, message likha hua hota hai, aur bhejna ya na bhejna aapke haath mein hai. Reminder sirf aapke apne customers ko jaata hai. Jo customer mana kar de (opt-out), uske liye WhatsApp button dikhta hi nahi.",
    ],
    [
      "Phone se chalega?",
      "Haan, sasta Android phone bhi chalega. App install nahi karna: Chrome mein link kholo aur login karo. Bade buttons, kam data.",
    ],
    [
      "Payment kaise?",
      "Free plan ke liye kuch nahi dena. Lite ya Pro ke liye app ke Plans page par UPI se pay karo aur UTR number bhejo; check karke 24 ghante ke andar plan chalu ho jaata hai. Aapke customers aapko seedha UPI ya cash dete hain. App sirf hisaab rakhta hai, paisa beech mein nahi aata.",
    ],
  ];
  return (
    <Section id="faq" title="Sawal jawab (FAQ)">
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
