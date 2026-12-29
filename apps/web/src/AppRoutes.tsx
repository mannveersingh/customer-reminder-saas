import { lazy, Suspense } from "react";
import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { ConfirmProvider } from "./components/Confirm";
import { ToastProvider } from "./components/Toast";
import { Loading, Screen } from "./components/ui";
import { AuthProvider, useAuth } from "./lib/auth";
import { BusinessProvider } from "./lib/business";
import { OWN_SHOP } from "./lib/ownDomain";
import { supabaseConfigured } from "./lib/supabase";
import { pendingInvite } from "./lib/staff";
import Admin from "./pages/Admin";
import Bill from "./pages/Bill";
import ForgotPassword from "./pages/ForgotPassword";
import Join from "./pages/Join";
import Login from "./pages/Login";
import NotFound from "./pages/NotFound";
import Onboarding from "./pages/Onboarding";
import PublicShop from "./pages/PublicShop";
import ResetPassword from "./pages/ResetPassword";
import Signup from "./pages/Signup";

// In a file of its own: customers who open a shop page never download the dashboard.
const DashboardRoutes = lazy(() => import("./DashboardRoutes"));

// Logged-out users go to /login and come back here after logging in.
function RequireAuth() {
  const { session, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Loading />;
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  // Came here from a staff invite, through login or a new account: finish that first.
  if (/^\/(dashboard|onboarding)/.test(location.pathname) && pendingInvite()) return <Navigate to="/join" replace />;
  return (
    <BusinessProvider key={session.user.id} userId={session.user.id}>
      <Outlet />
    </BusinessProvider>
  );
}

// /s or /s/: a shop link without the shop's name. Logged in: the dashboard. Otherwise: the
// home page. "Loading…" (never the 404 page) while the saved login is checked.
function ShopLinkWithoutName() {
  const { session, loading } = useAuth();
  if (loading) return <Loading />;
  return <Navigate to={session ? "/dashboard" : "/"} replace />;
}

// Every page that needs Supabase. App.tsx loads this file only when one of these pages
// opens, so the landing and legal pages stay small and fast.
export default function AppRoutes() {
  if (!supabaseConfigured) {
    return (
      <Screen>
        <p className="text-lg">
          Setup needed: put your Supabase URL and anon key in apps/web/.env.local (see .env.example), then restart
          npm run dev:web.
        </p>
      </Screen>
    );
  }
  return (
    <AuthProvider>
      <ToastProvider>
        <ConfirmProvider>
          <Pages />
        </ConfirmProvider>
      </ToastProvider>
    </AuthProvider>
  );
}

function Pages() {
  if (OWN_SHOP) {
    return (
      <Routes>
        <Route path="/" element={<PublicShop />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    );
  }
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/join" element={<Join />} />
      <Route path="/s" element={<ShopLinkWithoutName />} />
      <Route path="/s/:slug" element={<PublicShop />} />

      <Route element={<RequireAuth />}>
        <Route path="/onboarding" element={<Onboarding />} />
        <Route path="/bill/:id" element={<Bill />} />
        <Route path="/admin" element={<Admin />} />
        <Route
          path="/dashboard/*"
          element={
            <Suspense fallback={<Loading />}>
              <DashboardRoutes />
            </Suspense>
          }
        />
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
