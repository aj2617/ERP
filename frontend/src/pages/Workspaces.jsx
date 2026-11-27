import React, { lazy } from 'react';
import {
  Archive,
  Boxes,
  History,
  Building,
  Layers,
  FileSpreadsheet,
  PackageCheck,
  Truck,
  Factory,
  Cpu,
  ShieldCheck,
  ShoppingCart,
  FileText,
  Send,
  Users,
  BarChart3,
  DollarSign,
  CreditCard,
  Settings,
  UserCheck,
  Bell,
} from 'lucide-react';
import TabbedWorkspace from '../components/common/TabbedWorkspace';
import { useAuth } from '../context/AuthContext';

// Lazy-loaded module views
const InventoryPage = lazy(() => import('./inventory/InventoryPage'));
const ProductsPage = lazy(() => import('./inventory/ProductsPage'));
const StockLedgerPage = lazy(() => import('./inventory/StockLedgerPage'));
const WarehousesPage = lazy(() => import('./inventory/WarehousesPage'));
const CategoriesPage = lazy(() => import('./inventory/CategoriesPage'));

const PurchaseOrdersPage = lazy(() => import('./procurement/PurchaseOrdersPage'));
const GoodsReceiptsPage = lazy(() => import('./procurement/GoodsReceiptsPage'));
const SuppliersPage = lazy(() => import('./procurement/SuppliersPage'));

const ProductionOrdersPage = lazy(() => import('./production/ProductionOrdersPage'));
const BOMPage = lazy(() => import('./production/BOMPage'));
const QualityControlPage = lazy(() => import('./production/QualityControlPage'));

const SalesOrdersPage = lazy(() => import('./sales/SalesOrdersPage'));
const InvoicesPage = lazy(() => import('./sales/InvoicesPage'));
const DeliveriesPage = lazy(() => import('./sales/DeliveriesPage'));
const CustomersPage = lazy(() => import('./sales/CustomersPage'));

const ReportsPage = lazy(() => import('./finance/ReportsPage'));
const ExpensesPage = lazy(() => import('./finance/ExpensesPage'));
const PaymentsPage = lazy(() => import('./finance/PaymentsPage'));

const SettingsPage = lazy(() => import('./SettingsPage'));
const UsersPage = lazy(() => import('./admin/UsersPage'));
const EmployeesPage = lazy(() => import('./admin/EmployeesPage'));
const AuditLogsPage = lazy(() => import('./admin/AuditLogsPage'));
const NotificationsPage = lazy(() => import('./NotificationsPage'));

export const InventoryWorkspace = ({ defaultTab = 'stock' }) => (
  <TabbedWorkspace
    title="Inventory"
    subtitle="Track raw timber & finished furniture stock • Low-stock alerts • Full IN/OUT ledger"
    defaultTab={defaultTab}
    tabs={[
      { key: 'stock', label: 'Live Stock', icon: Archive, component: InventoryPage },
      { key: 'products', label: 'Products', icon: Boxes, component: ProductsPage },
      { key: 'ledger', label: 'History', icon: History, component: StockLedgerPage },
      { key: 'warehouses', label: 'Warehouses', icon: Building, component: WarehousesPage },
      { key: 'categories', label: 'Categories', icon: Layers, component: CategoriesPage },
    ]}
  />
);

export const PurchasingWorkspace = ({ defaultTab = 'orders' }) => (
  <TabbedWorkspace
    title="Purchasing"
    subtitle="Workflow: 1. Create PO → 2. Approve Order → 3. Receive Goods into Savar Depot"
    defaultTab={defaultTab}
    tabs={[
      { key: 'orders', label: 'Purchase Orders', icon: FileSpreadsheet, component: PurchaseOrdersPage },
      { key: 'receipts', label: 'Goods Receipts', icon: PackageCheck, component: GoodsReceiptsPage },
      { key: 'suppliers', label: 'Suppliers', icon: Truck, component: SuppliersPage },
    ]}
  />
);

export const ProductionWorkspace = ({ defaultTab = 'orders' }) => (
  <TabbedWorkspace
    title="Production"
    subtitle="Workflow: 1. Define Recipe (BOM) → 2. Start Work Order → 3. QC Pass → Finished Stock"
    defaultTab={defaultTab}
    tabs={[
      { key: 'orders', label: 'Work Orders', icon: Factory, component: ProductionOrdersPage },
      { key: 'bom', label: 'Recipes (BOM)', icon: Cpu, component: BOMPage },
      { key: 'qc', label: 'Quality Control', icon: ShieldCheck, component: QualityControlPage },
    ]}
  />
);

export const SalesWorkspace = ({ defaultTab = 'orders' }) => (
  <TabbedWorkspace
    title="Sales"
    subtitle="Workflow: 1. Create Order → 2. Confirm → 3. Dispatch & Invoice → Collect Payment"
    defaultTab={defaultTab}
    tabs={[
      { key: 'orders', label: 'Sales Orders', icon: ShoppingCart, component: SalesOrdersPage },
      { key: 'invoices', label: 'Invoices', icon: FileText, component: InvoicesPage },
      { key: 'deliveries', label: 'Deliveries', icon: Send, component: DeliveriesPage },
      { key: 'customers', label: 'Customers', icon: Users, component: CustomersPage },
    ]}
  />
);

export const FinanceWorkspace = ({ defaultTab = 'pnl' }) => {
  const { isAdmin, isManager } = useAuth();
  return (
    <TabbedWorkspace
      title="Finance"
      subtitle="Revenue vs COGS & Factory Expenses • Net Profit & Loss • Payment Ledger"
      defaultTab={defaultTab}
      tabs={[
        { key: 'pnl', label: 'Profit & Loss', icon: BarChart3, component: ReportsPage, visible: isAdmin || isManager },
        { key: 'expenses', label: 'Expenses', icon: DollarSign, component: ExpensesPage, visible: isAdmin || isManager },
        { key: 'payments', label: 'Payments', icon: CreditCard, component: PaymentsPage },
      ]}
    />
  );
};

export const SettingsWorkspace = ({ defaultTab = 'general' }) => {
  const { isAdmin, isManager } = useAuth();
  return (
    <TabbedWorkspace
      title="Settings & Team"
      subtitle="Account preferences, notifications, and staff roles"
      defaultTab={defaultTab}
      tabs={[
        { key: 'general', label: 'General', icon: Settings, component: SettingsPage },
        { key: 'notifications', label: 'Notifications', icon: Bell, component: NotificationsPage },
        { key: 'users', label: 'Users', icon: UserCheck, component: UsersPage, visible: isAdmin },
        { key: 'employees', label: 'Staff', icon: Users, component: EmployeesPage, visible: isAdmin || isManager },
        { key: 'audit-logs', label: 'Audit Logs', icon: ShieldCheck, component: AuditLogsPage, visible: isAdmin || isManager },
      ]}
    />
  );
};
