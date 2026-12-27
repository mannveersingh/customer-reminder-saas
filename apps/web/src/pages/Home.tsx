import { Link } from "react-router-dom";
import { buttonClass, Screen } from "../components/ui";
import { useAuth } from "../lib/auth";

export default function Home() {
  const { session } = useAuth();
  return (
    <Screen>
      <h1 className="text-3xl font-bold">Customers ko yaad dilao</h1>
      <p className="mt-3 text-lg text-gray-700">
        Reminders, orders, udhaar and payments for your shop or service business. All in one place.
      </p>
      <div className="mt-8 space-y-3">
        {session ? (
          <Link to="/dashboard" className={buttonClass()}>
            Open dashboard
          </Link>
        ) : (
          <>
            <Link to="/signup" className={buttonClass()}>
              Create free account
            </Link>
            <Link to="/login" className={buttonClass("secondary")}>
              Login
            </Link>
          </>
        )}
      </div>
    </Screen>
  );
}
