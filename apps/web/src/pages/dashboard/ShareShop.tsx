import { useState } from "react";
import { Link } from "react-router-dom";
import { CopyLink } from "../../components/BusinessFields";
import QrCode from "../../components/QrCode";
import { Alert, Button, buttonClass, Card, Heading } from "../../components/ui";
import { APP_NAME } from "../../config";
import { hasShop, shopLink, unbranded, useCurrentBusiness } from "../../lib/business";
import { posterImage } from "../../lib/poster";
import { whatsappShare } from "../../lib/reminders";
import { BackToSettings } from "./Settings";

// Share the shop: WhatsApp, copy, and a poster for the counter.
export default function ShareShop() {
  const { business } = useCurrentBusiness();
  const link = shopLink(business);
  const shop = hasShop(business.type);
  const call = shop ? "Scan karke order karo" : "Scan karke baat karo";
  const [error, setError] = useState("");
  const message = shop
    ? `Namaste! ${business.name} se ab ghar baithe order karo. Menu aur rate yahan dekho: ${link}\nDhanyavaad! 🙏`
    : `Namaste! ${business.name} se service ke liye yahan se baat karo: ${link}\nDhanyavaad! 🙏`;

  async function download() {
    setError("");
    const accent = getComputedStyle(document.documentElement).getPropertyValue("--color-accent").trim() || "#15803d";
    const blob = await posterImage(business.name, link, accent, call, !unbranded(business)).catch(() => null);
    if (!blob) return setError("Poster nahi bana. Neeche Print dabao, ya screenshot le lo.");
    const url = URL.createObjectURL(blob);
    Object.assign(document.createElement("a"), { href: url, download: `${business.slug}-qr-poster.png` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  return (
    <>
      <div className="print:hidden">
        <BackToSettings />
        <Heading title="Link aur QR poster" hint="Jitne log link dekhenge, utne order aayenge." />
        {!business.cover_path && !business.logo_path && (
          <Alert tone="warning">
            Abhi link ke saath aapki photo nahi dikhegi.{" "}
            <Link to="/dashboard/settings/profile" className="font-semibold underline">
              Dukaan ki photo lagao
            </Link>
          </Alert>
        )}
        <Card title="Link bhejo">
          <a href={whatsappShare(message)} target="_blank" rel="noopener noreferrer" className={buttonClass("primary", "mb-3")}>
            WhatsApp par link bhejo
          </a>
          <CopyLink url={link} />
        </Card>
        <h2 className="mb-1 text-lg font-bold">Counter ke liye QR poster</h2>
        <p className="mb-3 text-base text-gray-600">Print karke dukaan mein lagao. Customer scan karega aur aapka page khulega.</p>
        <div className="mb-4 grid grid-cols-2 gap-2">
          <Button size="sm" onClick={() => void download()}>
            Poster download karo
          </Button>
          <Button size="sm" variant="secondary" onClick={() => window.print()}>
            Print karo
          </Button>
        </div>
        {error && <Alert tone="error">{error}</Alert>}
      </div>

      <section aria-label="QR poster" className="overflow-hidden rounded-2xl border border-gray-300 text-center print:fixed print:inset-0 print:flex print:flex-col print:rounded-none print:border-0 print:bg-white">
        <p className="bg-accent px-4 py-8 text-3xl font-extrabold break-words text-white [print-color-adjust:exact] print:py-16 print:text-6xl">{business.name}</p>
        <div className="flex flex-col items-center p-6 print:flex-1 print:justify-center">
          <QrCode value={link} label="QR code: dukaan ka link" className="w-64 print:w-[14cm]" />
          <p className="mt-4 text-2xl font-extrabold print:text-5xl">{call}</p>
          <p className="mt-1 text-base break-all text-gray-700 print:mt-4 print:text-2xl">{link.replace(/^https?:\/\//, "")}</p>
        </div>
        <p className="bg-accent px-4 py-3 text-base font-semibold text-white [print-color-adjust:exact] print:py-6 print:text-xl">{unbranded(business) ? <>&nbsp;</> : `Powered by ${APP_NAME}`}</p>
      </section>
    </>
  );
}
