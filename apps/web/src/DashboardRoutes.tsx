import { Route, Routes } from "react-router-dom";
import Activity from "./pages/dashboard/Activity";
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
import OwnDomain from "./pages/dashboard/OwnDomain";
import PaymentConnect from "./pages/dashboard/PaymentConnect";
import PaymentFormPage from "./pages/dashboard/PaymentForm";
import Payments from "./pages/dashboard/Payments";
import Plans from "./pages/dashboard/Plans";
import ProductFormPage from "./pages/dashboard/ProductForm";
import Products from "./pages/dashboard/Products";
import Reports from "./pages/dashboard/Reports";
import Settings from "./pages/dashboard/Settings";
import ShareShop from "./pages/dashboard/ShareShop";
import ShopProfile from "./pages/dashboard/ShopProfile";
import Staff from "./pages/dashboard/Staff";
import Today from "./pages/dashboard/Today";
import NotFound from "./pages/NotFound";

// Everything under /dashboard. AppRoutes.tsx loads this file for logged-in users only.
export default function DashboardRoutes() {
  return (
    <Routes>
      <Route element={<DashboardLayout />}>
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
        <Route path="reports" element={<Reports />} />
        <Route path="settings" element={<Settings />} />
        <Route path="settings/profile" element={<ShopProfile />} />
        <Route path="settings/share" element={<ShareShop />} />
        <Route path="settings/domain" element={<OwnDomain />} />
        <Route path="settings/payment" element={<PaymentConnect />} />
        <Route path="settings/messages" element={<Messages />} />
        <Route path="settings/staff" element={<Staff />} />
        <Route path="settings/activity" element={<Activity />} />
        <Route path="plans" element={<Plans />} />
        <Route path="more" element={<More />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
