import { lazy, Suspense, useEffect } from "react";
import { Route, Routes, useLocation, useNavigationType } from "react-router-dom";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { Loading } from "./components/ui";
import { OWN_SHOP } from "./lib/ownDomain";
import Landing from "./pages/Landing";
import { FaqPage, PricingPage } from "./pages/InfoPages";
import Privacy from "./pages/Privacy";
import Terms from "./pages/Terms";

// The public pages load first and need no Supabase. Everything else (login, dashboard,
// shop pages) is in AppRoutes, which loads only when one of those pages opens.
const AppRoutes = lazy(() => import("./AppRoutes"));

// A link to another page opens it at the top, like a normal website. Back and forward keep
// the browser's scroll position, and links to a section (/#pricing) scroll to that section.
// Only a new path counts: changing a filter or tab (?tab=...) keeps the place on the page.
function ScrollToTop() {
  const { pathname, hash } = useLocation();
  const type = useNavigationType();
  useEffect(() => {
    if (type !== "POP" && !hash) window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function App() {
  // A shop's own domain has the shop's page and nothing else.
  if (OWN_SHOP) {
    return (
      <ErrorBoundary>
        <Suspense fallback={<Loading />}>
          <AppRoutes />
        </Suspense>
      </ErrorBoundary>
    );
  }
  return (
    <ErrorBoundary>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/pricing" element={<PricingPage />} />
        <Route path="/faq" element={<FaqPage />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/terms" element={<Terms />} />
        <Route
          path="*"
          element={
            <Suspense fallback={<Loading />}>
              <AppRoutes />
            </Suspense>
          }
        />
      </Routes>
    </ErrorBoundary>
  );
}
