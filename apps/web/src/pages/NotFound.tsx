import { useEffect } from "react";
import { Link } from "react-router-dom";
import { buttonClass, Heading, Screen } from "../components/ui";
import { useAuth } from "../lib/auth";
import { usePageTitle } from "../lib/usePageTitle";

export default function NotFound() {
  const { session } = useAuth();
  usePageTitle("Page not found");
  // The host sends every address to the app, so tell search engines this one isn't a page.
  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex";
    document.head.append(meta);
    return () => meta.remove();
  }, []);

  return (
    <Screen>
      <p aria-hidden="true" className="text-6xl font-extrabold text-gray-200">
        404
      </p>
      <Heading title="Page not found" hint="Ye page nahi mila. Link check karo, ya neeche se aage jao." />
      <div className="space-y-3">
        {session ? (
          <Link to="/dashboard" className={buttonClass()}>
            Go to dashboard
          </Link>
        ) : (
          <Link to="/" className={buttonClass()}>
            Go to home
          </Link>
        )}
        <Link to={session ? "/" : "/login"} className={buttonClass("secondary")}>
          {session ? "Home page" : "Login"}
        </Link>
      </div>
    </Screen>
  );
}
