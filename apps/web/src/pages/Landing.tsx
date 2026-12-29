import { lazy, Suspense } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { SiteFooter, SiteHeader } from "../components/Site";
import { Phone, ShopScreen } from "../components/PhoneMock";
import { buttonClass } from "../components/ui";
import { APP_TAGLINE } from "../config";
import { hasSavedSession } from "../lib/savedSession";
import { usePublicPage } from "../lib/usePageTitle";

// Everything below the first screen is a separate file that loads after the top is on
// screen, so the page opens quickly on slow phones and networks.
const LandingMore = lazy(() => import("./LandingMore"));

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-accent" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  );
}

// The three things the app does, in one drawing: order page, order alert, reminder. Drawn with
// CSS, so there is no image to download. The names are made up, and the caption says so.
function HeroPicture() {
  return (
    <figure className="mx-auto w-full max-w-sm">
      <div role="img" aria-label="Namoona: phone par dukaan ka order page, naye order ki khabar, aur WhatsApp reminder" className="relative pt-14 pb-24">
        <Phone className="mr-0 ml-auto max-w-68">
          <ShopScreen />
        </Phone>
        <div aria-hidden="true" className="absolute top-0 left-0 w-52 rounded-2xl border border-gray-200 bg-white p-3 shadow-lg">
          <p className="text-xs font-semibold text-accent">Naya order</p>
          <p className="text-sm font-bold text-gray-900">Ramesh Kumar · ₹378</p>
          <p className="text-xs text-gray-600">Atta 5 kg x 1, Milk x 2</p>
        </div>
        <div aria-hidden="true" className="absolute bottom-0 left-0 w-64 rounded-2xl rounded-bl-sm bg-[#d9fdd3] p-3 text-sm text-gray-900 shadow-lg">
          Namaste Priya ji, aapka 20 L water jar khatam hone wala hoga. Naya bhej dein?
          <span className="mt-1 block text-right text-xs text-gray-600">WhatsApp reminder · 10:15</span>
        </div>
      </div>
      <figcaption className="mt-3 text-center text-sm text-gray-600">Ye namoona hai. Aapki dukaan ka naam aur saaman aayega.</figcaption>
    </figure>
  );
}

export default function Landing() {
  usePublicPage("/");
  const location = useLocation();
  // Opening the site with a saved login (e.g. from the home screen) goes to the dashboard.
  // Coming here from a link inside the site shows the page.
  if (location.key === "default" && hasSavedSession()) return <Navigate to="/dashboard" replace />;

  return (
    <>
      <SiteHeader />
      <main>
        <section className="overflow-hidden bg-linear-to-b from-accent-soft to-white">
          <div className="mx-auto grid max-w-5xl items-center gap-10 px-4 pt-8 pb-14 md:grid-cols-[1.1fr_1fr] md:gap-6 md:pt-16 md:pb-20">
            <div>
              <p className="text-base font-semibold text-accent-dark">Dukaan aur service business ke liye</p>
              <h1 className="mt-3 text-[2.75rem] leading-[1.05] font-extrabold tracking-tight text-balance text-gray-900 md:text-6xl">{APP_TAGLINE}</h1>
              <p className="mt-5 max-w-xl text-xl leading-snug text-gray-700">
                Apna order link WhatsApp par bhejo. Sahi din par reminder do. Udhaar ka hisaab apne aap.
              </p>
              <div className="mt-7 grid max-w-md gap-3 min-[400px]:grid-cols-2">
                <Link to="/signup" className={buttonClass("primary", "", "lg")}>
                  Free shuru karo
                </Link>
                <a href="#demo" className={buttonClass("secondary", "", "lg")}>
                  Demo dekho
                </a>
              </div>
              <p className="mt-3 text-base text-gray-600">Free plan mein 50 customers tak. Koi card nahi chahiye.</p>
              <p className="mt-6 flex max-w-md items-start gap-3 border-t border-accent/20 pt-5 text-base font-semibold text-gray-900">
                <LockIcon />
                <span>
                  Paisa seedha aapke bank mein. <span className="inline-block">Customer data sirf aapka.</span>
                </span>
              </p>
            </div>
            <HeroPicture />
          </div>
        </section>
        <Suspense fallback={<div className="min-h-screen" />}>
          <LandingMore />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}
