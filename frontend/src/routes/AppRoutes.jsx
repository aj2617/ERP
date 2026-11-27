import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute from './ProtectedRoute';
import DashboardLayout from '../components/layout/DashboardLayout';
import LoadingSpinner from '../components/common/LoadingSpinner';

import Login from '../pages/Login';
import NotFound from '../pages/NotFound';
import {
  InventoryWorkspace,
  PurchasingWorkspace,
  ProductionWorkspace,
  SalesWorkspace,
  FinanceWorkspace,
  SettingsWorkspace,
} from '../pages/Workspaces';

const Dashboard = lazy(() => import('../pages/Dashboard'));

const PageLoader = () => (
  <div className="flex items-center justify-center min-h-[60vh]">
    <LoadingSpinner size="lg" />
  </div>
);

export const AppRoutes = () => {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/login" element={<Login />} />

        <Route element={<ProtectedRoute />}>
          <Route element={<DashboardLayout />}>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<Dashboard />} />

            {/* Inventory Workspace */}
            <Route
              element={<ProtectedRoute allowedRoles={['Admin', 'Manager', 'Inventory Staff']} />}
            >
              <Route path="/inventory" element={<InventoryWorkspace defaultTab="stock" />} />
              <Route path="/products" element={<InventoryWorkspace defaultTab="products" />} />
              <Route path="/stock-ledger" element={<InventoryWorkspace defaultTab="ledger" />} />
              <Route path="/warehouses" element={<InventoryWorkspace defaultTab="warehouses" />} />
              <Route path="/categories" element={<InventoryWorkspace defaultTab="categories" />} />
            </Route>

            {/* Purchasing Workspace */}
            <Route
              element={
                <ProtectedRoute
                  allowedRoles={['Admin', 'Manager', 'Purchase Staff', 'Inventory Staff']}
                />
              }
            >
              <Route path="/purchase-orders" element={<PurchasingWorkspace defaultTab="orders" />} />
              <Route path="/goods-receipts" element={<PurchasingWorkspace defaultTab="receipts" />} />
              <Route path="/suppliers" element={<PurchasingWorkspace defaultTab="suppliers" />} />
            </Route>

            {/* Production Workspace */}
            <Route
              element={<ProtectedRoute allowedRoles={['Admin', 'Manager', 'Production Staff']} />}
            >
              <Route path="/production-orders" element={<ProductionWorkspace defaultTab="orders" />} />
              <Route path="/bom" element={<ProductionWorkspace defaultTab="bom" />} />
              <Route path="/quality-control" element={<ProductionWorkspace defaultTab="qc" />} />
            </Route>

            {/* Sales Workspace */}
            <Route element={<ProtectedRoute allowedRoles={['Admin', 'Manager', 'Sales Staff']} />}>
              <Route path="/sales-orders" element={<SalesWorkspace defaultTab="orders" />} />
              <Route path="/invoices" element={<SalesWorkspace defaultTab="invoices" />} />
              <Route path="/deliveries" element={<SalesWorkspace defaultTab="deliveries" />} />
              <Route path="/customers" element={<SalesWorkspace defaultTab="customers" />} />
            </Route>

            {/* Finance Workspace */}
            <Route element={<ProtectedRoute allowedRoles={['Admin', 'Manager', 'Sales Staff']} />}>
              <Route path="/reports" element={<FinanceWorkspace defaultTab="pnl" />} />
              <Route path="/expenses" element={<FinanceWorkspace defaultTab="expenses" />} />
              <Route path="/payments" element={<FinanceWorkspace defaultTab="payments" />} />
            </Route>

            {/* Settings & Team Workspace */}
            <Route path="/settings" element={<SettingsWorkspace defaultTab="general" />} />
            <Route path="/notifications" element={<SettingsWorkspace defaultTab="notifications" />} />
            <Route element={<ProtectedRoute allowedRoles={['Admin']} />}>
              <Route path="/users" element={<SettingsWorkspace defaultTab="users" />} />
            </Route>
            <Route element={<ProtectedRoute allowedRoles={['Admin', 'Manager']} />}>
              <Route path="/employees" element={<SettingsWorkspace defaultTab="employees" />} />
              <Route path="/audit-logs" element={<SettingsWorkspace defaultTab="audit-logs" />} />
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
};

export default AppRoutes;
