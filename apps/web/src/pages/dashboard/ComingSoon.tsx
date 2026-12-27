import { Alert, Heading } from "../../components/ui";
import { SECTIONS, type SectionId } from "../../lib/sections";

// Placeholder for sections that are not built yet.
export default function ComingSoon({ id }: { id: SectionId }) {
  const section = SECTIONS[id];
  return (
    <>
      <Heading title={section.label} hint={section.hint} />
      <Alert>Coming soon.</Alert>
    </>
  );
}
