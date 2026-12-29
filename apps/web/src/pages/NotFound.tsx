import { Link } from "react-router-dom";
import { buttonClass, Heading, Screen } from "../components/ui";
import { useAuth } from "../lib/auth";
import { pageTitle } from "../lib/meta";
import { usePageHead } from "../lib/usePageTitle";

export default function NotFound() {
  const { session } = useAuth();
  // The host sends every address to the app; without a description, search engines skip it.
  usePageHead(pageTitle("Page nahi mila"));

  return (
    <Screen>
      <p aria-hidden="true" className="text-6xl font-extrabold text-gray-200">
        404
      </p>
      <Heading title="Ye page nahi mila" hint="Link check karo, ya neeche se aage jao." />
      <div className="space-y-3">
        {session ? (
          <Link to="/dashboard" className={buttonClass()}>
            Dashboard kholo
          </Link>
        ) : (
          <Link to="/" className={buttonClass()}>
            Home par jao
          </Link>
        )}
        <Link to={session ? "/" : "/login"} className={buttonClass("secondary")}>
          {session ? "Home page" : "Login"}
        </Link>
      </div>
    </Screen>
  );
}
