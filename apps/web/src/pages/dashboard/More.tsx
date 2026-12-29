import { Link } from "react-router-dom";
import { buttonClass, Heading } from "../../components/ui";
import { useBusiness, useCurrentBusiness } from "../../lib/business";
import { BOTTOM_NAV_COUNT, sectionsFor } from "../../lib/sections";

// Phone menu for the sections that don't fit in the bottom bar.
export default function More() {
  const { business, role } = useCurrentBusiness();
  const { shops } = useBusiness();
  const rest = sectionsFor(business.type, role).slice(BOTTOM_NAV_COUNT);
  return (
    <>
      <Heading title="More" hint="Baaki options yahan hain." />
      {rest.length > 0 && <ul className="divide-y divide-gray-200 overflow-hidden rounded-2xl border border-gray-200">
        {rest.map((s) => (
          <li key={s.path}>
            <Link to={s.path} className="flex min-h-14 items-center justify-between px-4 text-lg font-medium hover:bg-gray-50">
              {s.label}
              <span aria-hidden="true" className="text-2xl text-gray-400">
                ›
              </span>
            </Link>
          </li>
        ))}
      </ul>}
      {/* Someone who works in a shop may have one of their own too. */}
      {!shops.some((s) => s.role === "owner") && (
        <Link to="/onboarding?new=1" className={buttonClass("secondary", "mt-6")}>
          Apni dukaan banao, free
        </Link>
      )}
    </>
  );
}
