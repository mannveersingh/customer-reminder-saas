import { Link } from "react-router-dom";
import { buttonClass, Heading, Screen } from "../components/ui";

export default function NotFound() {
  return (
    <Screen>
      <Heading title="Page not found" hint="Ye page nahi mila." />
      <Link to="/" className={buttonClass("secondary")}>
        Go to home
      </Link>
    </Screen>
  );
}
