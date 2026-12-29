import type { BusinessType } from "./business";
import type { Role } from "./staff";

export type Section = {
  path: string;
  label: string;
  hint: string; // Hinglish helper text under the page heading
  types: BusinessType[];
  role: Role; // the least that is needed: staff < manager < owner
};

const ALL: BusinessType[] = ["shop", "service", "both"];
const SHOP: BusinessType[] = ["shop", "both"];
const SERVICE: BusinessType[] = ["service", "both"];

export const SECTIONS = {
  today: { path: "/dashboard", label: "Today", hint: "Aaj ke reminders, orders aur payments yahan dikhenge.", types: ALL, role: "staff" },
  customers: { path: "/dashboard/customers", label: "Customers", hint: "Apne sabhi customers ek jagah dekho.", types: ALL, role: "manager" },
  products: { path: "/dashboard/products", label: "Products", hint: "Apne products aur unke rate yahan daalo.", types: SHOP, role: "staff" },
  jobs: { path: "/dashboard/jobs", label: "Jobs", hint: "Service aur repair ke kaam yahan dekho.", types: SERVICE, role: "manager" },
  orders: { path: "/dashboard/orders", label: "Orders", hint: "Customers ke orders yahan aayenge.", types: SHOP, role: "staff" },
  payments: { path: "/dashboard/payments", label: "Payments", hint: "Udhaar aur payment ka hisaab.", types: ALL, role: "manager" },
  reports: { path: "/dashboard/reports", label: "Reports", hint: "Bikri, customers aur aapka page: sab ka hisaab.", types: ALL, role: "manager" },
  settings: { path: "/dashboard/settings", label: "Settings", hint: "Apne business ki details badlo.", types: ALL, role: "owner" },
  plans: { path: "/dashboard/plans", label: "Plans", hint: "Apna plan dekho, upgrade ya renew karo.", types: ALL, role: "owner" },
} satisfies Record<string, Section>;

export type SectionId = keyof typeof SECTIONS;

// On phones the first four sections sit in the bottom bar; the rest are under "More".
export const BOTTOM_NAV_COUNT = 4;

const RANK: Record<Role, number> = { staff: 0, manager: 1, owner: 2 };
export const roleAllows = (role: Role, needed: Role) => RANK[role] >= RANK[needed];

// Sections shown for this business type and role, in menu order.
export function sectionsFor(type: BusinessType, role: Role = "owner"): Section[] {
  return Object.values(SECTIONS).filter((s) => s.types.includes(type) && roleAllows(role, s.role));
}

// Which role a page needs. The database decides what anyone can read or change; this only
// keeps people away from pages that would be empty for them.
export function pageRole(path: string): Role {
  if (path === "/dashboard/settings/share") return "manager";
  if (path.startsWith("/dashboard/dues") || path.startsWith("/dashboard/products/")) return "manager";
  return sectionForPath(path)?.role ?? "staff";
}

// The menu section a page belongs to, e.g. /dashboard/customers/123 -> Customers.
// Dues open from Today, machines from a customer, AMC renewals from Jobs.
export function sectionForPath(path: string): Section | undefined {
  if (path === "/dashboard" || path.startsWith("/dashboard/dues")) return SECTIONS.today;
  if (path.startsWith("/dashboard/machines")) return SECTIONS.customers;
  if (path.startsWith("/dashboard/amc")) return SECTIONS.jobs;
  return Object.values(SECTIONS).find(
    (s) => s.path !== "/dashboard" && (path === s.path || path.startsWith(`${s.path}/`)),
  );
}
