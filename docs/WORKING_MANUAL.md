# Smart Manufacturing ERP — Working Manual & Role Access Guide
**Organization:** Bengal Timber & Furniture Ltd. (Bangladesh)  
**Web App URL:** `http://localhost:3000` | **API Base:** `http://localhost:8000/api/v1/`

---

## 1. Quick Start & Demo Accounts

All 6 demo roles are pre-configured in the system. You can click the **Quick Fill** buttons on the Login screen or type them manually (Password for all: `AdminPass123!`):

| Role | Username | Staff Name & Department | Primary Responsibility |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin` | Tariq Rahman — Executive Management | Full system access, user creation, role assignment, all operations |
| **Manager** | `manager_john` | Nusrat Jahan — Factory Operations | Approves POs, manages finances/expenses, views P&L, oversees all departments |
| **Inventory Staff** | `inv_sarah` | Kamrul Hasan — Savar Timber Depot | Manages products, warehouses, stock balances, and receives goods (GRN) |
| **Purchase Staff** | `pur_mike` | Rafiqul Islam — Raw Material Procurement | Manages suppliers and drafts Purchase Orders (PO) |
| **Production Staff** | `prod_david` | Mahmudul Haque — Woodwork & Lacquer | Creates BOM recipes, runs Work Orders, performs Quality Control (QC) |
| **Sales Staff** | `sales_emily` | Farhana Akter — Gulshan & Banani B2B | Manages customers, creates Sales Orders, dispatches deliveries, generates invoices |

---

## 2. Role-Based Access Control (RBAC) Matrix

Both the **Frontend Sidebar** and **Backend API** enforce strict role permissions (`backend/core/permissions.py`). Even if someone tries to call an API directly, unauthorized actions are blocked with `403 Forbidden`.

| Feature / Module | Admin | Manager | Inventory Staff | Purchase Staff | Production Staff | Sales Staff |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Dashboard & Notifications** | ✅ Full | ✅ Full | ✅ View | ✅ View | ✅ View | ✅ View |
| **Inventory** (Products, Warehouses, Stock, Ledger) | ✅ Full | ✅ Full | ✅ Full | ❌ Hidden | ❌ Hidden | ❌ Hidden |
| **Suppliers & Purchase Orders (Create/Edit)** | ✅ Full | ✅ Full | 👁️ View | ✅ Full | ❌ Hidden | ❌ Hidden |
| **Approve Purchase Orders** | ✅ Yes | ✅ Yes | ❌ No | ❌ No | ❌ No | ❌ No |
| **Goods Receipt (GRN — Stock Intake)** | ✅ Full | ✅ Full | ✅ Full | 👁️ View | ❌ Hidden | ❌ Hidden |
| **Production** (BOM, Work Orders, QC) | ✅ Full | ✅ Full | ❌ Hidden | ❌ Hidden | ✅ Full | ❌ Hidden |
| **Sales** (Customers, Orders, Deliveries, Invoices) | ✅ Full | ✅ Full | ❌ Hidden | ❌ Hidden | ❌ Hidden | ✅ Full |
| **Finance — Record Payments & Expenses** | ✅ Full | ✅ Full | ❌ Hidden | ❌ Hidden | ❌ Hidden | 👁️ View Only |
| **Finance — Profit & Loss (P&L) Reports** | ✅ Full | ✅ Full | ❌ Hidden | ❌ Hidden | ❌ Hidden | ❌ Hidden |
| **Staff Directory (`Employees`)** | ✅ Full | ✅ Full | 👁️ Own Profile | 👁️ Own Profile | 👁️ Own Profile | 👁️ Own Profile |
| **User Accounts & Role Assignment** | ✅ Full | ❌ Hidden | ❌ Hidden | ❌ Hidden | ❌ Hidden | ❌ Hidden |

*(Legend: ✅ Full = Create, Read, Update; 👁️ View = Read-only / Own data only; ❌ Hidden = Not visible in menu and write-blocked by API)*

---

## 3. How the ERP Works (End-to-End Business Flow)

The ERP connects **5 core stages** automatically so stock and money always stay accurate:

```
[1. Purchasing] ──► [2. Inventory (Raw)] ──► [3. Production & QC] ──► [4. Inventory (Finished)] ──► [5. Sales & Finance]
  Create PO &        GRN adds timber/         BOM deducts raw stock      QC Passed adds beds/        Dispatch deducts stock,
  Approve            hardware to Savar        & builds furniture         sofas to Gazipur Hub        Invoice & Collect Cash
```

### Stage 1: Buying Raw Materials (Purchasing $\rightarrow$ Inventory)
1. **Purchase Staff** (`pur_mike`) goes to **Purchasing $\rightarrow$ Purchase Orders** and creates a PO (e.g., 100 SQFT Segun Plank from *Sylhet Timber & Sawmills Ltd.*). Status starts as `DRAFT`.
2. **Manager** (`manager_john`) clicks **Approve** on the PO. Status becomes `APPROVED`.
3. **Inventory Staff** (`inv_sarah`) goes to **Purchasing $\rightarrow$ Goods Receipts** (or clicks Receive on the PO) and logs the received quantity into **Savar Timber & Raw Material Depot**.
4. **Automatic Result**: Physical stock increases immediately, and an immutable `IN` entry is recorded in **Inventory $\rightarrow$ History**.

### Stage 2: Manufacturing Furniture (Production & Quality Control)
1. **Production Staff** (`prod_david`) defines a recipe in **Production $\rightarrow$ Recipes (BOM)** (e.g., *1 Royal Segun King Size Bed* needs *35 SQFT Segun Plank + 2 Marine Plywood + 3L Berger Lacquer*).
2. Go to **Production $\rightarrow$ Work Orders**, create a work order for e.g. `4` Beds, and click **Start Production**.
   - **Automatic Result**: System checks Savar Depot stock; if sufficient, it atomically deducts the raw materials (`OUT` ledger entry). If stock drops below minimum level, a **Low Stock Notification** is automatically triggered!
3. Click **Complete Production** to log the output batch, then go to **Quality Control** and record how many passed vs. failed.
   - **Automatic Result**: Only **Accepted (Passed)** units are added to **Gazipur Finished Furniture Hub**.

### Stage 3: Selling & Collecting Money (Sales $\rightarrow$ Finance)
1. **Sales Staff** (`sales_emily`) goes to **Sales $\rightarrow$ Sales Orders**, selects a customer (e.g., *Banani Prestige Living Showroom*), adds furniture items, and creates the order. The system verifies the customer's credit limit.
2. Click **Confirm**, then **Dispatch Delivery** from **Gazipur Finished Furniture Hub**.
   - **Automatic Result**: Finished goods stock is atomically deducted (`OUT` ledger entry).
3. Generate an **Invoice** from the order.
4. **Manager / Admin** records the customer's **Payment** (Bank Transfer / Cheque / Cash) against the invoice under **Sales $\rightarrow$ Invoices** or **Finance $\rightarrow$ Payments**. The invoice automatically updates from `UNPAID` $\rightarrow$ `PARTIALLY_PAID` $\rightarrow$ `PAID`.

### Stage 4: Tracking Expenses & Profit (Finance)
1. **Manager / Admin** goes to **Finance $\rightarrow$ Expenses** and records factory bills (e.g., Savar factory rent, DESCO electricity, carpenter payroll, transport).
2. Open **Finance $\rightarrow$ Profit & Loss** (or **Dashboard**) to see real-time:
   - **Total Revenue** (Invoiced Sales)
   - **Cost of Goods Sold (COGS)** (Actual raw materials consumed in production)
   - **Operating Expenses** (Factory bills)
   - **Net Profit & Margin %**

---

## 4. Workspace Quick Reference (7 Menu Items)

1. **Dashboard**: Real-time KPIs, Revenue vs. Cost chart, Production status chart, Low-Stock alert banner, and 1-click shortcut buttons (`+ Buy Materials`, `+ Manufacture`, `+ New Sale`, `+ Add Expense`).
2. **Inventory**: Tabs for `Live Stock`, `Products`, `History` (double-entry ledger), `Warehouses`, and `Categories`.
3. **Purchasing**: Tabs for `Purchase Orders`, `Goods Receipts`, and `Suppliers`.
4. **Production**: Tabs for `Work Orders`, `Recipes (BOM)`, and `Quality Control`.
5. **Sales**: Tabs for `Sales Orders`, `Invoices`, `Deliveries`, and `Customers`.
6. **Finance**: Tabs for `Profit & Loss`, `Expenses`, and `Payments`.
7. **Settings & Team**: Tabs for `General`, `Notifications`, `Users` (Admin only), and `Staff` (Admin/Manager).
