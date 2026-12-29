import { lazy, Suspense } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { SiteFooter, SiteHeader } from "../components/Site";
import { buttonClass } from "../components/ui";
import { APP_NAME, APP_TAGLINE } from "../config";
import { hasSavedSession } from "../lib/savedSession";
import { demoWhatsappLink } from "../lib/site";
import { usePublicPage } from "../lib/usePageTitle";

// Everything below the first screen is a separate file that loads after the top is on
// screen, so the page opens quickly on slow phones and networks.
const LandingMore = lazy(() => import("./LandingMore"));

export default function Landing() {
  usePublicPage("/");
  const location = useLocation();
  // Opening the site with a saved login (e.g. from the home screen) goes to the dashboard.
  // Coming here from a link inside the site shows the page.
  if (location.key === "default" && hasSavedSession()) return <Navigate to="/dashboard" replace />;
  const demo = demoWhatsappLink();

  return (
    <>
      <SiteHeader />
      <main>
        <section className="mx-auto max-w-5xl px-4 pt-6 pb-12 md:pt-16 md:pb-20">
          <p className="mb-4 inline-block rounded-full bg-accent-soft px-3 py-1 text-sm font-semibold text-accent-dark">
            Dukaan aur service business ke liye
          </p>
          <h1 className="max-w-3xl text-4xl leading-tight font-extrabold tracking-tight text-balance md:text-6xl">
            {APP_TAGLINE}
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-gray-700 md:text-xl">
            {APP_NAME}: dukaan aur service business ke liye due reminders, order link, udhaar hisaab — sab ek jagah.
          </p>
          <div className="mt-8 grid max-w-md gap-3">
            <Link to="/signup" className={buttonClass("primary", "", "lg")}>
              Free shuru karo
            </Link>
            {demo && (
              <a href={demo} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary")}>
                WhatsApp par demo dekho
              </a>
            )}
          </div>
          <p className="mt-3 text-sm text-gray-600">Free plan mein 50 customers tak. Koi card nahi chahiye.</p>
        </section>
        <Suspense fallback={<div className="min-h-screen" />}>
          <LandingMore />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}
