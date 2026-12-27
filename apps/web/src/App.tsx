import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { Loading } from "./components/ui";
import { AuthProvider, useAuth } from "./lib/auth";
import { BusinessProvider } from "./lib/business";
import Bill from "./pages/Bill";
import Amc from "./pages/dashboard/Amc";
import AssetFormPage from "./pages/dashboard/AssetForm";
import ComingSoon from "./pages/dashboard/ComingSoon";
import CustomerDetail from "./pages/dashboard/CustomerDetail";
import CustomerFormPage from "./pages/dashboard/CustomerForm";
import CustomerImport from "./pages/dashboard/CustomerImport";
import Customers from "./pages/dashboard/Customers";
import DueFormPage from "./pages/dashboard/DueForm";
import Dues from "./pages/dashboard/Dues";
import JobFormPage from "./pages/dashboard/JobForm";
import Jobs from "./pages/dashboard/Jobs";
import DashboardLayout from "./pages/dashboard/Layout";
import More from "./pages/dashboard/More";
import OrderDetail from "./pages/dashboard/OrderDetail";
import Orders from "./pages/dashboard/Orders";
import PaymentFormPage from "./pages/dashboard/PaymentForm";
import Plans from "./pages/dashboard/Plans";
import ProductFormPage from "./pages/dashboard/ProductForm";
import Products from "./pages/dashboard/Products";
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
          <Route path="/bill/:id" element={<Bill />} />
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
            <Route
              path="payments"
              element={<ComingSoon id="payments" action={{ to: "/dashboard/payments/new", label: "Record payment" }} />}
            />
            <Route path="payments/new" element={<PaymentFormPage />} />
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
