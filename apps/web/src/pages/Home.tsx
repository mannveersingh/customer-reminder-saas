import { Link } from "react-router-dom";
import Page from "./Page";
import { APP_NAME } from "../config";

const btn = "block rounded-lg bg-green-600 px-4 py-4 text-center text-lg font-semibold text-white";

export default function Home() {
  return (
    <Page title={APP_NAME}>
      <p className="mb-6 text-gray-700">Customers ko yaad dilao. Reminders, orders and payments in one place.</p>
      <div className="space-y-3">
        <Link to="/signup" className={btn}>Signup</Link>
        <Link to="/login" className={btn}>Login</Link>
      </div>
    </Page>
  );
}
