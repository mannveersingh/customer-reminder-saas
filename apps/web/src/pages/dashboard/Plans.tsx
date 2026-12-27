import { PlanInfo } from "../../components/BusinessFields";
import { Alert, Card, Heading } from "../../components/ui";
import { useCurrentBusiness } from "../../lib/business";
import { SECTIONS } from "../../lib/sections";

export default function Plans() {
  const { business } = useCurrentBusiness();
  return (
    <>
      <Heading title="Plans" hint={SECTIONS.plans.hint} />
      <Card title="Your plan">
        <PlanInfo plan={business.plan} expiresAt={business.plan_expires_at} />
      </Card>
      <Alert>Upgrading to Lite or Pro is coming soon.</Alert>
    </>
  );
}
