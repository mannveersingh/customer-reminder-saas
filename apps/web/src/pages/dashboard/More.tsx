import { Link } from "react-router-dom";
import { Heading } from "../../components/ui";
import { useCurrentBusiness } from "../../lib/business";
import { BOTTOM_NAV_COUNT, sectionsFor } from "../../lib/sections";

// Phone menu for the sections that don't fit in the bottom bar.
export default function More() {
  const { business } = useCurrentBusiness();
  const rest = sectionsFor(business.type).slice(BOTTOM_NAV_COUNT);
  return (
    <>
      <Heading title="More" hint="Baaki options yahan hain." />
      <ul className="divide-y divide-gray-200 overflow-hidden rounded-2xl border border-gray-200">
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
      </ul>
    </>
  );
}
