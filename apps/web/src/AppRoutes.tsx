import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { ConfirmProvider } from "./components/Confirm";
import { ToastProvider } from "./components/Toast";
import { Loading, Screen } from "./components/ui";
import { AuthProvider, useAuth } from "./lib/auth";
import { BusinessProvider } from "./lib/business";
import { supabaseConfigured } from "./lib/supabase";
import Admin from "./pages/Admin";
import Bill from "./pages/Bill";
import Amc from "./pages/dashboard/Amc";
import AssetFormPage from "./pages/dashboard/AssetForm";
import CustomerDetail from "./pages/dashboard/CustomerDetail";
import CustomerFormPage from "./pages/dashboard/CustomerForm";
import CustomerImport from "./pages/dashboard/CustomerImport";
import Customers from "./pages/dashboard/Customers";
import DueFormPage from "./pages/dashboard/DueForm";
import Dues from "./pages/dashboard/Dues";
import JobFormPage from "./pages/dashboard/JobForm";
import Jobs from "./pages/dashboard/Jobs";
import DashboardLayout from "./pages/dashboard/Layout";
import Messages from "./pages/dashboard/Messages";
import More from "./pages/dashboard/More";
import OrderDetail from "./pages/dashboard/OrderDetail";
import Orders from "./pages/dashboard/Orders";
import PaymentConnect from "./pages/dashboard/PaymentConnect";
import PaymentFormPage from "./pages/dashboard/PaymentForm";
import Payments from "./pages/dashboard/Payments";
import Plans from "./pages/dashboard/Plans";
import ProductFormPage from "./pages/dashboard/ProductForm";
import Products from "./pages/dashboard/Products";
import Settings from "./pages/dashboard/Settings";
import ShareShop from "./pages/dashboard/ShareShop";
import ShopProfile from "./pages/dashboard/ShopProfile";
import Today from "./pages/dashboard/Today";
import ForgotPassword from "./pages/ForgotPassword";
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
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/s" element={<ShopLinkWithoutName />} />
      <Route path="/s/:slug" element={<PublicShop />} />

      <Route element={<RequireAuth />}>
        <Route path="/onboarding" element={<Onboarding />} />
        <Route path="/bill/:id" element={<Bill />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/dashboard" element={<DashboardLayout />}>
          <Route index element={<Today />} />
          <Route path="customers" element={<Customers />} />
          <Route path="customers/new" element={<CustomerFormPage />} />
          <Route path="customers/import" element={<CustomerImport />} />
          <Route path="customers/:id" element={<CustomerDetail />} />
          <Route path="customers/:id/edit" element={<CustomerFormPage />} />
          <Route path="customers/:id/machines/new" element={<AssetFormPage />} />
          <Route path="machines/:assetId" element={<AssetFormPage />} />
          <Route path="dues" element={<Dues />} />
          <Route path="dues/new" element={<DueFormPage />} />
          <Route path="products" element={<Products />} />
          <Route path="products/new" element={<ProductFormPage />} />
          <Route path="products/:id" element={<ProductFormPage />} />
          <Route path="jobs" element={<Jobs />} />
          <Route path="jobs/new" element={<JobFormPage />} />
          <Route path="jobs/:id/edit" element={<JobFormPage />} />
          <Route path="amc" element={<Amc />} />
          <Route path="orders" element={<Orders />} />
          <Route path="orders/:id" element={<OrderDetail />} />
          <Route path="payments" element={<Payments />} />
          <Route path="payments/new" element={<PaymentFormPage />} />
          <Route path="settings" element={<Settings />} />
          <Route path="settings/profile" element={<ShopProfile />} />
          <Route path="settings/share" element={<ShareShop />} />
          <Route path="settings/payment" element={<PaymentConnect />} />
          <Route path="settings/messages" element={<Messages />} />
          <Route path="plans" element={<Plans />} />
          <Route path="more" element={<More />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
