import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { APP_NAME, SUPPORT_EMAIL } from "../config";
import { hasSavedSession } from "../lib/savedSession";
import { usePageTitle } from "../lib/usePageTitle";

// The frame of the public pages (landing, privacy, terms). No Supabase code here.

const navLink = "flex min-h-11 items-center rounded-xl px-3 text-base font-semibold text-gray-800 hover:bg-gray-50";

export function SiteHeader() {
  const loggedIn = hasSavedSession();
  return (
    <header className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4">
      <Link to="/" className="flex min-h-11 items-center text-lg font-bold text-accent">
        {APP_NAME}
      </Link>
      <Link to={loggedIn ? "/dashboard" : "/login"} className={navLink}>
        {loggedIn ? "Open dashboard" : "Login"}
      </Link>
    </header>
  );
}

const footerLink = "flex min-h-11 items-center text-base text-gray-700 underline-offset-4 hover:underline";

export function SiteFooter() {
  return (
    <footer className="border-t border-gray-200 bg-gray-50">
      <div className="mx-auto max-w-5xl px-4 py-8">
        <p className="text-lg font-bold text-accent">{APP_NAME}</p>
        <p className="mt-1 text-base text-gray-600">Dukaan aur service business ke liye reminders, orders aur udhaar hisaab.</p>
        <nav aria-label="Footer" className="mt-4 grid grid-cols-2 gap-x-4 sm:flex sm:flex-wrap sm:gap-x-8">
          <Link to="/signup" className={footerLink}>
            Free account
          </Link>
          <Link to="/login" className={footerLink}>
            Login
          </Link>
          <Link to="/#pricing" className={footerLink}>
            Pricing
          </Link>
          <Link to="/#faq" className={footerLink}>
            FAQ
          </Link>
          <Link to="/privacy" className={footerLink}>
            Privacy Policy
          </Link>
          <Link to="/terms" className={footerLink}>
            Terms
          </Link>
        </nav>
        <p className="mt-4 text-base text-gray-700">
          Help:{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`} className="font-medium break-words text-accent underline">
            {SUPPORT_EMAIL}
          </a>
        </p>
        <p className="mt-6 text-sm text-gray-600">
          © {new Date().getFullYear()} {APP_NAME}. Aapke customers ka data aapka hai. Hum use kabhi bechte ya share nahi karte.
        </p>
      </div>
    </footer>
  );
}

// Privacy Policy and Terms: same frame, short Hinglish summary on top.
export function LegalPage({ title, updated, summary, children }: { title: string; updated: string; summary: ReactNode; children: ReactNode }) {
  usePageTitle(title);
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
