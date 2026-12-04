import React, { Suspense, lazy } from 'react';
import { createBrowserRouter } from 'react-router-dom';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { MainLayout } from '@/components/layout/MainLayout';
import { ProtectedRoute } from './ProtectedRoute';

// Lazy-loaded pages for fast initial load (route-level code splitting)
const LandingPage = lazy(() => import('@/pages/public/LandingPage').then((m) => ({ default: m.LandingPage })));
const PublicReceiptPage = lazy(() => import('@/pages/public/PublicReceiptPage').then((m) => ({ default: m.PublicReceiptPage })));
const LoginPage = lazy(() => import('@/pages/auth/LoginPage').then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import('@/pages/auth/RegisterPage').then((m) => ({ default: m.RegisterPage })));
const ForgotPasswordPage = lazy(() => import('@/pages/auth/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })));
const ResetPasswordPage = lazy(() => import('@/pages/auth/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })));
const DashboardPage = lazy(() => import('@/pages/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const ProductsPage = lazy(() => import('@/pages/products/ProductsPage').then((m) => ({ default: m.ProductsPage })));
const BranchesPage = lazy(() => import('@/pages/branches/BranchesPage').then((m) => ({ default: m.BranchesPage })));
const InventoryPage = lazy(() => import('@/pages/inventory/InventoryPage').then((m) => ({ default: m.InventoryPage })));
const PurchasesPage = lazy(() => import('@/pages/purchases/PurchasesPage').then((m) => ({ default: m.PurchasesPage })));
const SuppliersPage = lazy(() => import('@/pages/suppliers/SuppliersPage').then((m) => ({ default: m.SuppliersPage })));
const POSPage = lazy(() => import('@/pages/pos/POSPage').then((m) => ({ default: m.POSPage })));
const CustomersPage = lazy(() => import('@/pages/customers/CustomersPage').then((m) => ({ default: m.CustomersPage })));
const SalesPage = lazy(() => import('@/pages/sales/SalesPage').then((m) => ({ default: m.SalesPage })));
const FinancePage = lazy(() => import('@/pages/finance/FinancePage').then((m) => ({ default: m.FinancePage })));
const ReportsPage = lazy(() => import('@/pages/reports/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const EmployeesPage = lazy(() => import('@/pages/employees/EmployeesPage').then((m) => ({ default: m.EmployeesPage })));
const SettingsPage = lazy(() => import('@/pages/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const AdminPage = lazy(() => import('@/pages/admin/AdminPage').then((m) => ({ default: m.AdminPage })));
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));

const PageLoader: React.FC = () => (
  <div className="min-h-[40vh] flex items-center justify-center p-6">
    <div className="flex items-center gap-2.5 text-xs font-medium text-gray-500">
      <span className="w-4 h-4 rounded-full border-2 border-emerald-500 border-t-transparent animate-spin" />
      <span>Yuklanmoqda...</span>
    </div>
  </div>
);

const withSuspense = (node: React.ReactNode) => (
  <Suspense fallback={<PageLoader />}>{node}</Suspense>
);

export const router = createBrowserRouter([
  // Public Landing Page (redirects authenticated users straight to /dashboard)
  { path: '/', element: withSuspense(<LandingPage />) },

  // Public auth routes
  {
    element: <AuthLayout />,
    children: [
      { path: '/login', element: withSuspense(<LoginPage />) },
      { path: '/register', element: withSuspense(<RegisterPage />) },
      { path: '/forgot-password', element: withSuspense(<ForgotPasswordPage />) },
      { path: '/reset-password', element: withSuspense(<ResetPasswordPage />) },
    ],
  },

  // Public electronic receipt page (opened via receipt QR code)
  { path: '/receipt/:saleNumber', element: withSuspense(<PublicReceiptPage />) },

  // Protected app routes
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <MainLayout />,
        children: [
          { path: '/dashboard', element: withSuspense(<DashboardPage />) },
          { path: '/pos', element: withSuspense(<POSPage />) },
          { path: '/products', element: withSuspense(<ProductsPage />) },
          { path: '/branches', element: withSuspense(<BranchesPage />) },
          { path: '/inventory', element: withSuspense(<InventoryPage />) },
          { path: '/purchases', element: withSuspense(<PurchasesPage />) },
          { path: '/suppliers', element: withSuspense(<SuppliersPage />) },
          { path: '/customers', element: withSuspense(<CustomersPage />) },
          { path: '/sales', element: withSuspense(<SalesPage />) },
          { path: '/finance', element: withSuspense(<FinancePage />) },
          { path: '/reports', element: withSuspense(<ReportsPage />) },
          { path: '/employees', element: withSuspense(<EmployeesPage />) },
          { path: '/settings', element: withSuspense(<SettingsPage />) },
          { path: '/admin', element: withSuspense(<AdminPage />) },
        ],
      },
    ],
  },

  // 404 Catch-all
  { path: '*', element: withSuspense(<NotFoundPage />) },
]);
