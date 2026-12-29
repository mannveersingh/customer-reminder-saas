import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { APP_NAME, APP_TAGLINE, SUPPORT_EMAIL } from "../config";
import type { PublicPath } from "../lib/meta";
import { hasSavedSession } from "../lib/savedSession";
import { usePublicPage } from "../lib/usePageTitle";
import { Logo } from "./Logo";

// The brand frame of every page outside the dashboard. No Supabase code here.

const navLink = "flex min-h-12 items-center rounded-xl px-2 text-base font-semibold text-gray-800 hover:bg-gray-50 sm:px-3";

// `action` replaces the links on the right, e.g. with a logout button.
export function SiteHeader({ action }: { action?: ReactNode }) {
  const loggedIn = hasSavedSession();
  return (
    <header className="border-b border-gray-100">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-2 px-4">
        <Link to="/" aria-label={`${APP_NAME} home`} className="flex min-h-12 items-center">
          <Logo />
        </Link>
        {action ?? (
          <nav aria-label="Main" className="flex items-center">
            <Link to="/pricing" className={`${navLink} ${loggedIn ? "max-[360px]:hidden" : ""}`}>
              Pricing
            </Link>
            <Link to="/faq" className={`${navLink} max-[420px]:hidden`}>
              FAQ
            </Link>
            <Link to={loggedIn ? "/dashboard" : "/login"} className={`${navLink} text-accent`}>
              {loggedIn ? "Dashboard" : "Login"}
            </Link>
          </nav>
        )}
      </div>
    </header>
  );
}

const FOOTER_LINKS: [path: string, label: string][] = [
  ["/", "Home"],
  ["/pricing", "Pricing"],
  ["/faq", "FAQ"],
  ["/signup", "Free account"],
  ["/login", "Login"],
  ["/privacy", "Privacy Policy"],
  ["/terms", "Terms"],
];

export function SiteFooter() {
  return (
    <footer className="border-t border-gray-200 bg-gray-50">
      <div className="mx-auto max-w-5xl px-4 py-8">
        <Logo />
        <p className="mt-2 text-base font-semibold text-gray-800">{APP_TAGLINE}</p>
        <p className="mt-1 text-base text-gray-600">Dukaan aur service business ke liye reminders, orders aur udhaar hisaab.</p>
        <nav aria-label="Footer" className="mt-4 grid grid-cols-2 gap-x-4 sm:flex sm:flex-wrap sm:gap-x-8">
          {FOOTER_LINKS.map(([path, label]) => (
            <Link key={path} to={path} className="flex min-h-12 items-center text-base text-gray-700 underline-offset-4 hover:underline">
              {label}
            </Link>
          ))}
        </nav>
        <p className="mt-4 text-base text-gray-700">
          Madad chahiye?{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`} className="inline-block py-2 font-medium break-words text-accent underline">
            {SUPPORT_EMAIL}
          </a>
        </p>
        <p className="mt-4 text-sm text-gray-600">
          © {new Date().getFullYear()} {APP_NAME}. Aapke customers ka data aapka hai. Hum use kabhi bechte ya share nahi karte.
        </p>
      </div>
    </footer>
  );
}

// Privacy Policy and Terms: same frame, short Hinglish summary on top.
export function LegalPage({ path, title, updated, summary, children }: { path: PublicPath; title: string; updated: string; summary: ReactNode; children: ReactNode }) {
  usePublicPage(path);
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-4 pt-4 pb-12">
        <h1 className="text-3xl font-bold">{title}</h1>
        <p className="mt-1 text-sm text-gray-600">Last updated: {updated}</p>
        <div className="mt-5 rounded-2xl bg-accent-soft p-4 text-base text-accent-dark">{summary}</div>
        <div className="mt-2 text-base leading-relaxed text-gray-800 [&_a]:font-medium [&_a]:break-words [&_a]:text-accent [&_a]:underline [&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-bold [&_li]:mt-1 [&_p]:mt-3 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-6">
          {children}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
