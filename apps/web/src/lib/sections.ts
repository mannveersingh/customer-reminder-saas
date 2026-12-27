import type { BusinessType } from "./business";

export type Section = {
  path: string;
  label: string;
  hint: string; // Hinglish helper text under the page heading
  types: BusinessType[];
};

const ALL: BusinessType[] = ["shop", "service", "both"];
const SHOP: BusinessType[] = ["shop", "both"];
const SERVICE: BusinessType[] = ["service", "both"];

export const SECTIONS = {
  today: { path: "/dashboard", label: "Today", hint: "Aaj ke reminders, orders aur payments yahan dikhenge.", types: ALL },
  customers: { path: "/dashboard/customers", label: "Customers", hint: "Apne sabhi customers ek jagah dekho.", types: ALL },
  products: { path: "/dashboard/products", label: "Products", hint: "Apne products aur unke rate yahan daalo.", types: SHOP },
  jobs: { path: "/dashboard/jobs", label: "Jobs", hint: "Service aur repair ke kaam yahan dekho.", types: SERVICE },
  orders: { path: "/dashboard/orders", label: "Orders", hint: "Customers ke orders yahan aayenge.", types: SHOP },
  payments: { path: "/dashboard/payments", label: "Payments", hint: "Udhaar aur payment ka hisaab.", types: ALL },
  settings: { path: "/dashboard/settings", label: "Settings", hint: "Apne business ki details badlo.", types: ALL },
  plans: { path: "/dashboard/plans", label: "Plans", hint: "Apna plan dekho, upgrade ya renew karo.", types: ALL },
} satisfies Record<string, Section>;

export type SectionId = keyof typeof SECTIONS;

// On phones the first four sections sit in the bottom bar; the rest are under "More".
export const BOTTOM_NAV_COUNT = 4;

// Sections shown for this business type, in menu order.
export function sectionsFor(type: BusinessType): Section[] {
  return Object.values(SECTIONS).filter((s) => s.types.includes(type));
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
