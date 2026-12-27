import { useParams } from "react-router-dom";
import Page from "./Page";

export default function PublicShop() {
  const { slug } = useParams();
  return (
    <Page title="Shop">
      <p className="text-gray-700">Shop page for: {slug}</p>
      <p className="text-gray-700">Coming soon.</p>
    </Page>
  );
}
