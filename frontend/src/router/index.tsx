import React, { Suspense, lazy } from 'react';
import { createBrowserRouter } from 'react-router-dom';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { MainLayout } from '@/components/layout/MainLayout';
import { ProtectedRoute } from './ProtectedRoute';

/**
 * Auto-reloads once if a stale browser tab requests an old JS chunk right after a new Vercel deploy.
 */
function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      const mod = await factory();
      sessionStorage.removeItem('dokonpro_chunk_reloaded');
      return mod;
    } catch (err: any) {
      const msg = String(err?.message || err || '');
      const isChunkError =
        msg.includes('Failed to fetch dynamically imported module') ||
        msg.includes('Importing a module script failed') ||
        msg.includes('ChunkLoadError');
      if (isChunkError && !sessionStorage.getItem('dokonpro_chunk_reloaded')) {
        sessionStorage.setItem('dokonpro_chunk_reloaded', '1');
        window.location.reload();
        return new Promise<never>(() => {});
      }
      throw err;
    }
  });
}

// Lazy-loaded pages for fast initial load (route-level code splitting)
const LandingPage = lazyWithRetry(() => import('@/pages/public/LandingPage').then((m) => ({ default: m.LandingPage })));
const PublicReceiptPage = lazyWithRetry(() => import('@/pages/public/PublicReceiptPage').then((m) => ({ default: m.PublicReceiptPage })));
const LoginPage = lazyWithRetry(() => import('@/pages/auth/LoginPage').then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazyWithRetry(() => import('@/pages/auth/RegisterPage').then((m) => ({ default: m.RegisterPage })));
const ForgotPasswordPage = lazyWithRetry(() => import('@/pages/auth/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })));
const ResetPasswordPage = lazyWithRetry(() => import('@/pages/auth/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })));
const DashboardPage = lazyWithRetry(() => import('@/pages/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const ProductsPage = lazyWithRetry(() => import('@/pages/products/ProductsPage').then((m) => ({ default: m.ProductsPage })));
const BranchesPage = lazyWithRetry(() => import('@/pages/branches/BranchesPage').then((m) => ({ default: m.BranchesPage })));
const InventoryPage = lazyWithRetry(() => import('@/pages/inventory/InventoryPage').then((m) => ({ default: m.InventoryPage })));
const PurchasesPage = lazyWithRetry(() => import('@/pages/purchases/PurchasesPage').then((m) => ({ default: m.PurchasesPage })));
const SuppliersPage = lazyWithRetry(() => import('@/pages/suppliers/SuppliersPage').then((m) => ({ default: m.SuppliersPage })));
const POSPage = lazyWithRetry(() => import('@/pages/pos/POSPage').then((m) => ({ default: m.POSPage })));
const CustomersPage = lazyWithRetry(() => import('@/pages/customers/CustomersPage').then((m) => ({ default: m.CustomersPage })));
const SalesPage = lazyWithRetry(() => import('@/pages/sales/SalesPage').then((m) => ({ default: m.SalesPage })));
const FinancePage = lazyWithRetry(() => import('@/pages/finance/FinancePage').then((m) => ({ default: m.FinancePage })));
const ReportsPage = lazyWithRetry(() => import('@/pages/reports/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const EmployeesPage = lazyWithRetry(() => import('@/pages/employees/EmployeesPage').then((m) => ({ default: m.EmployeesPage })));
const SettingsPage = lazyWithRetry(() => import('@/pages/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const AdminPage = lazyWithRetry(() => import('@/pages/admin/AdminPage').then((m) => ({ default: m.AdminPage })));
const NotFoundPage = lazyWithRetry(() => import('@/pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));

const PageLoader: React.FC = () => (
  <div className="min-h-[40vh] flex items-center justify-center p-6">
    <div className="flex items-center gap-2.5 text-xs font-medium text-gray-500">
      <span className="w-4 h-4 rounded-full border-2 border-emerald-500 border-t-transparent animate-spin" />
      <span>Yuklanmoqda...</span>
    </div>
  </div>
);

const RouteErrorFallback: React.FC = () => (
  <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
    <div className="max-w-md w-full bg-white rounded-2xl shadow-lg border border-gray-200 p-6 text-center space-y-4">
      <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
        <AlertTriangle className="w-6 h-6" />
      </div>
      <div>
        <h2 className="text-lg font-bold text-gray-900">Dastur yangilandi yoki ulanish uzildi</h2>
        <p className="text-xs text-gray-500 mt-1 leading-relaxed">
          Yangi versiyani yuklash uchun sahifani yangilang.
        </p>
      </div>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer"
      >
        <RefreshCw className="w-4 h-4" />
        Sahifani yangilash
      </button>
    </div>
  </div>
);

const withSuspense = (node: React.ReactNode) => (
  <Suspense fallback={<PageLoader />}>{node}</Suspense>
);

export const router = createBrowserRouter([
  // Public Landing Page (redirects authenticated users straight to /dashboard)
  { path: '/', element: withSuspense(<LandingPage />), errorElement: <RouteErrorFallback /> },

  // Public auth routes
  {
    element: <AuthLayout />,
    errorElement: <RouteErrorFallback />,
    children: [
      { path: '/login', element: withSuspense(<LoginPage />) },
      { path: '/register', element: withSuspense(<RegisterPage />) },
      { path: '/forgot-password', element: withSuspense(<ForgotPasswordPage />) },
      { path: '/reset-password', element: withSuspense(<ResetPasswordPage />) },
    ],
  },

  // Public electronic receipt page (opened via receipt QR code)
  { path: '/receipt/:saleNumber', element: withSuspense(<PublicReceiptPage />), errorElement: <RouteErrorFallback /> },

  // Protected app routes
  {
    element: <ProtectedRoute />,
    errorElement: <RouteErrorFallback />,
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
  { path: '*', element: withSuspense(<NotFoundPage />), errorElement: <RouteErrorFallback /> },
]);
