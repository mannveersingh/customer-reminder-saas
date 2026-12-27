import { Alert, Heading } from "../../components/ui";
import { useCurrentBusiness } from "../../lib/business";
import { SECTIONS } from "../../lib/sections";

export default function Today() {
  const { business } = useCurrentBusiness();
  return (
    <>
      <Heading title="Today" hint={SECTIONS.today.hint} />
      <p className="mb-6 text-lg">
        Namaste! <strong>{business.name}</strong> is set up.
      </p>
      <Alert>Your daily list of reminders, orders and payments is coming soon.</Alert>
    </>
  );
}
