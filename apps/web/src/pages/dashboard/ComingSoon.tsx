import { Link } from "react-router-dom";
import { Alert, buttonClass, Heading } from "../../components/ui";
import { SECTIONS, type SectionId } from "../../lib/sections";

// Placeholder for sections that are not built yet. `action` links to what already works.
export default function ComingSoon({ id, action }: { id: SectionId; action?: { to: string; label: string } }) {
  const section = SECTIONS[id];
  return (
    <>
      <Heading title={section.label} hint={section.hint} />
      {action && (
        <Link to={action.to} className={buttonClass("primary", "mb-5")}>
          {action.label}
        </Link>
      )}
      <Alert>Coming soon.</Alert>
    </>
  );
}
