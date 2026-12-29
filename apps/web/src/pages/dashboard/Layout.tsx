import { Link, Navigate, Outlet, useLocation } from "react-router-dom";
import { InstallBanner, UpdateBanner } from "../../components/AppBanners";
import { Logo } from "../../components/Logo";
import { LoadError, LogoutButton } from "../../components/Session";
import { Alert, buttonClass, Loading } from "../../components/ui";
import { useBusiness } from "../../lib/business";
import { dayOf, formatDay } from "../../lib/dates";
import { pageTitle } from "../../lib/meta";
import { PLAN_NAMES, planExpired } from "../../lib/plans";
import { BOTTOM_NAV_COUNT, sectionForPath, sectionsFor } from "../../lib/sections";
import { usePageHead } from "../../lib/usePageTitle";

function tabClass(active: boolean) {
  return `flex h-16 items-center justify-center border-t-2 px-0.5 text-xs font-semibold min-[360px]:text-[13px] ${
    active ? "border-accent text-accent" : "border-transparent text-gray-600"
  }`;
}

export default function DashboardLayout() {
  const { status, business, reload } = useBusiness();
  const { pathname } = useLocation();
  usePageHead(pageTitle(sectionForPath(pathname.replace(/\/+$/, ""))?.label ?? "Dashboard"));

  if (status === "loading") return <Loading />;
  if (status === "error") return <LoadError onRetry={reload} />;
  if (!business) return <Navigate to="/onboarding" replace />;

  const current = sectionForPath(pathname.replace(/\/+$/, ""));
  // A section this business type doesn't use (e.g. Products for a service business): go to Today.
  if (current && !current.types.includes(business.type)) return <Navigate to="/dashboard" replace />;

  const sections = sectionsFor(business.type);
  const bottom = sections.slice(0, BOTTOM_NAV_COUNT);
  const moreActive = !current || !bottom.includes(current);

  return (
    <div className="md:flex">
      <aside className="hidden md:sticky md:top-0 md:flex md:h-dvh md:w-60 md:shrink-0 md:flex-col md:border-r md:border-gray-200 print:hidden">
        <Link to="/dashboard" className="px-6 py-4">
          <Logo />
        </Link>
        <nav className="flex flex-col gap-1 px-3">
          {sections.map((s) => (
            <Link
              key={s.path}
              to={s.path}
              aria-current={s === current ? "page" : undefined}
              className={`rounded-xl px-4 py-3 text-lg font-medium ${
                s === current ? "bg-accent-soft text-accent-dark" : "text-gray-700 hover:bg-gray-50"
              }`}
            >
              {s.label}
            </Link>
          ))}
        </nav>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-10 flex h-14 items-center justify-between gap-3 border-b border-gray-200 bg-white px-4 print:hidden">
          <p className="truncate text-lg font-semibold">{business.name}</p>
          <LogoutButton />
        </header>
        <main className="mx-auto max-w-2xl px-4 pt-6 pb-28 md:pb-10">
          <UpdateBanner />
          {pathname.replace(/\/+$/, "") === "/dashboard" && <InstallBanner />}
          {planExpired(business) && (
            <Alert tone="warning">
              <strong className="block">Plan expire ho gaya, Free limits lagu hain, data safe hai.</strong>
              <span className="block text-sm">
                Your {PLAN_NAMES[business.plan]} plan ended on {formatDay(dayOf(business.plan_expires_at!))}.
              </span>
              {pathname !== "/dashboard/plans" && (
                <Link to="/dashboard/plans" className={buttonClass("primary", "mt-3", "sm")}>
                  Renew plan
                </Link>
              )}
            </Alert>
          )}
          <Outlet />
        </main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-5 border-t border-gray-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden print:hidden">
        {bottom.map((s) => (
          <Link key={s.path} to={s.path} aria-current={s === current ? "page" : undefined} className={tabClass(s === current)}>
            {s.label}
          </Link>
        ))}
        <Link to="/dashboard/more" aria-current={moreActive ? "page" : undefined} className={tabClass(moreActive)}>
          More
        </Link>
      </nav>
    </div>
  );
}
