import { Link } from "react-router-dom";
import { isAdmin } from "../lib/admin";
import { useLoad } from "../lib/useLoad";
import { buttonClass } from "./ui";

// Shown only to admins. Not a security check: the admin page and the database check again.
export function AdminLink({ userId, className = "" }: { userId: string; className?: string }) {
  const admin = useLoad(`is-admin:${userId}`, isAdmin);
  if (!admin.data) return null;
  return (
    <Link to="/admin" className={buttonClass("secondary", className)}>
      Open admin panel
    </Link>
  );
}
