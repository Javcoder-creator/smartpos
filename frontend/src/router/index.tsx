import React from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { MainLayout } from '@/components/layout/MainLayout';
import { ProtectedRoute } from './ProtectedRoute';
import { LoginPage } from '@/pages/auth/LoginPage';
import { RegisterPage } from '@/pages/auth/RegisterPage';
import { ForgotPasswordPage } from '@/pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from '@/pages/auth/ResetPasswordPage';
import { DashboardPage } from '@/pages/dashboard/DashboardPage';
import { ProductsPage } from '@/pages/products/ProductsPage';
import { BranchesPage } from '@/pages/branches/BranchesPage';
import { InventoryPage } from '@/pages/inventory/InventoryPage';
import { PurchasesPage } from '@/pages/purchases/PurchasesPage';
import { SuppliersPage } from '@/pages/suppliers/SuppliersPage';
import { POSPage } from '@/pages/pos/POSPage';
import { CustomersPage } from '@/pages/customers/CustomersPage';
import { SalesPage } from '@/pages/sales/SalesPage';
import { FinancePage } from '@/pages/finance/FinancePage';
import { ReportsPage } from '@/pages/reports/ReportsPage';
import { EmployeesPage } from '@/pages/employees/EmployeesPage';
import { SettingsPage } from '@/pages/settings/SettingsPage';
import { AdminPage } from '@/pages/admin/AdminPage';
import { PublicReceiptPage } from '@/pages/public/PublicReceiptPage';
import { LandingPage } from '@/pages/public/LandingPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { Card } from '@/components/ui/Card';

// Generic module placeholder for upcoming phases
const ModulePlaceholder = ({ title, desc }: { title: string; desc: string }) => (
  <div className="space-y-4">
    <Card title={title} subtitle={desc}>
      <div className="p-8 text-center bg-gray-50 rounded-xl border border-dashed border-gray-200">
        <h4 className="text-sm font-semibold text-gray-800">{title} moduli</h4>
        <p className="text-xs text-gray-500 mt-1 max-w-md mx-auto">
          Ushbu modul keyingi bosqichda to‘liq funksional shaklda ulanadi.
        </p>
      </div>
    </Card>
  </div>
);

export const router = createBrowserRouter([
  // Public Landing Page (redirects authenticated users straight to /dashboard)
  { path: '/', element: <LandingPage /> },

  // Public auth routes
  {
    element: <AuthLayout />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
      { path: '/forgot-password', element: <ForgotPasswordPage /> },
      { path: '/reset-password', element: <ResetPasswordPage /> },
    ],
  },

  // Public electronic receipt page (opened via receipt QR code)
  { path: '/receipt/:saleNumber', element: <PublicReceiptPage /> },

  // Protected app routes
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <MainLayout />,
        children: [
          { path: '/dashboard', element: <DashboardPage /> },
          {
            path: '/pos',
            element: <POSPage />,
          },
          {
            path: '/products',
            element: <ProductsPage />,
          },
          {
            path: '/branches',
            element: <BranchesPage />,
          },
          {
            path: '/inventory',
            element: <InventoryPage />,
          },
          {
            path: '/purchases',
            element: <PurchasesPage />,
          },
          {
            path: '/suppliers',
            element: <SuppliersPage />,
          },
          {
            path: '/customers',
            element: <CustomersPage />,
          },
          {
            path: '/sales',
            element: <SalesPage />,
          },
          {
            path: '/finance',
            element: <FinancePage />,
          },
          {
            path: '/reports',
            element: <ReportsPage />,
          },
          {
            path: '/employees',
            element: <EmployeesPage />,
          },
          {
            path: '/settings',
            element: <SettingsPage />,
          },
          {
            path: '/admin',
            element: <AdminPage />,
          },
        ],
      },
    ],
  },

  // 404 Catch-all
  { path: '*', element: <NotFoundPage /> },
]);
