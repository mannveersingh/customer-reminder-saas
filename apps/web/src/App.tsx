import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { Loading } from "./components/ui";
import { AuthProvider, useAuth } from "./lib/auth";
import { BusinessProvider } from "./lib/business";
import ComingSoon from "./pages/dashboard/ComingSoon";
import DashboardLayout from "./pages/dashboard/Layout";
import More from "./pages/dashboard/More";
import Plans from "./pages/dashboard/Plans";
import Settings from "./pages/dashboard/Settings";
import Today from "./pages/dashboard/Today";
import ForgotPassword from "./pages/ForgotPassword";
import Home from "./pages/Home";
import Login from "./pages/Login";
import NotFound from "./pages/NotFound";
import Onboarding from "./pages/Onboarding";
import PublicShop from "./pages/PublicShop";
import ResetPassword from "./pages/ResetPassword";
import Signup from "./pages/Signup";

// Logged-out users go to /login and come back here after logging in.
function RequireAuth() {
  const { session, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Loading />;
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return (
    <BusinessProvider key={session.user.id} userId={session.user.id}>
      <Outlet />
    </BusinessProvider>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/s/:slug" element={<PublicShop />} />

        <Route element={<RequireAuth />}>
          <Route path="/onboarding" element={<Onboarding />} />
          <Route path="/dashboard" element={<DashboardLayout />}>
            <Route index element={<Today />} />
            <Route path="customers" element={<ComingSoon id="customers" />} />
            <Route path="products" element={<ComingSoon id="products" />} />
            <Route path="jobs" element={<ComingSoon id="jobs" />} />
            <Route path="orders" element={<ComingSoon id="orders" />} />
            <Route path="payments" element={<ComingSoon id="payments" />} />
            <Route path="settings" element={<Settings />} />
            <Route path="plans" element={<Plans />} />
            <Route path="more" element={<More />} />
          </Route>
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
    </AuthProvider>
  );
}
