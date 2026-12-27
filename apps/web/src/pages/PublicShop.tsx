import { useParams } from "react-router-dom";
import { Heading, Screen } from "../components/ui";

export default function PublicShop() {
  const { slug } = useParams();
  return (
    <Screen>
      <Heading title="Shop" hint={`Shop page for: ${slug}`} />
      <p className="text-lg text-gray-700">Coming soon.</p>
    </Screen>
  );
}
