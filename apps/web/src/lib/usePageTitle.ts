import { useEffect } from "react";
import { pageTitle } from "./meta";

// Sets the browser tab title while a page is open, and puts the default back afterwards.
export function usePageTitle(title?: string) {
  useEffect(() => {
    document.title = pageTitle(title);
    return () => {
      document.title = pageTitle();
    };
  }, [title]);
}
