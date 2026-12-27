import { Link, Navigate, NavLink, Outlet, useLocation } from "react-router-dom";
import { Loading, LoadError } from "../../components/ui";
import { APP_NAME } from "../../config";
import { logout } from "../../lib/auth";
import { useBusiness } from "../../lib/business";
import { BOTTOM_NAV_COUNT, SECTIONS, sectionsFor } from "../../lib/sections";

function tabClass(active: boolean) {
  return `flex h-16 items-center justify-center border-t-2 px-0.5 text-xs font-semibold min-[360px]:text-[13px] ${
    active ? "border-accent text-accent" : "border-transparent text-gray-600"
  }`;
}

export default function DashboardLayout() {
  const { status, business, reload } = useBusiness();
  const { pathname } = useLocation();

  if (status === "loading") return <Loading />;
  if (status === "error") return <LoadError onRetry={reload} />;
  if (!business) return <Navigate to="/onboarding" replace />;

  const path = pathname.replace(/\/+$/, "");
  const sections = sectionsFor(business.type);
  // A section this business type doesn't use (e.g. Products for a service business): go to Today.
  const isSection = Object.values(SECTIONS).some((s) => s.path === path);
  if (isSection && !sections.some((s) => s.path === path)) return <Navigate to="/dashboard" replace />;

  const bottom = sections.slice(0, BOTTOM_NAV_COUNT);
  const moreActive = !bottom.some((s) => s.path === path);

  return (
    <div className="md:flex">
      <aside className="hidden md:sticky md:top-0 md:flex md:h-dvh md:w-60 md:shrink-0 md:flex-col md:border-r md:border-gray-200">
        <p className="px-6 py-4 text-lg font-bold text-accent">{APP_NAME}</p>
        <nav className="flex flex-col gap-1 px-3">
          {sections.map((s) => (
            <NavLink
              key={s.path}
              to={s.path}
              end
              className={({ isActive }) =>
                `rounded-xl px-4 py-3 text-lg font-medium ${isActive ? "bg-accent-soft text-accent-dark" : "text-gray-700 hover:bg-gray-50"}`
              }
            >
              {s.label}
            </NavLink>
          ))}
        </nav>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-10 flex h-14 items-center justify-between gap-3 border-b border-gray-200 bg-white px-4">
          <p className="truncate text-lg font-semibold">{business.name}</p>
          <button
            type="button"
            onClick={logout}
            className="h-11 shrink-0 rounded-xl px-3 text-base font-medium text-gray-700 hover:bg-gray-50"
          >
            Logout
          </button>
        </header>
        <main className="mx-auto max-w-2xl px-4 pt-6 pb-28 md:pb-10">
          <Outlet />
        </main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-5 border-t border-gray-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
        {bottom.map((s) => (
          <NavLink key={s.path} to={s.path} end className={({ isActive }) => tabClass(isActive)}>
            {s.label}
          </NavLink>
        ))}
        <Link to="/dashboard/more" aria-current={moreActive ? "page" : undefined} className={tabClass(moreActive)}>
          More
        </Link>
      </nav>
    </div>
  );
}
