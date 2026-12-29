import { lazy, Suspense, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { SiteFooter, SiteHeader } from "../components/Site";
import { buttonClass, Loading } from "../components/ui";
import type { PublicPath } from "../lib/meta";
import { usePublicPage } from "../lib/usePageTitle";

// /pricing and /faq: the same sections as on the home page, each with an address, a title and
// a link preview of its own.
const Pricing = lazy(() => import("./LandingMore").then((m) => ({ default: m.Pricing })));
const Faq = lazy(() => import("./LandingMore").then((m) => ({ default: m.Faq })));

function InfoPage({ path, children }: { path: PublicPath; children: ReactNode }) {
  usePublicPage(path);
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className="flex-1">
        <Suspense fallback={<Loading />}>{children}</Suspense>
        <div className="mx-auto max-w-md px-4 pt-8 pb-12">
          <Link to="/signup" className={buttonClass("primary", "", "lg")}>
            Free shuru karo
          </Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

export const PricingPage = () => (
  <InfoPage path="/pricing">
    <Pricing page />
  </InfoPage>
);

export const FaqPage = () => (
  <InfoPage path="/faq">
    <Faq page />
  </InfoPage>
);
