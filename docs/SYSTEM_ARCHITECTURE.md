# Smart Manufacturing ERP — System Architecture Specification

## 1. Architectural Philosophy & Strategy
The **Smart Manufacturing ERP** is engineered as a robust, professional-grade **Modular Monolith** with a decoupled **Two-Tier Client-Server Architecture**. 

### Core Architectural Decisions:
1. **Decoupled Client-Server**:
   - **Frontend**: Single Page Application (SPA) built with React 18, Vite, Tailwind CSS, React Router v6, Axios, Recharts, and React Hook Form with Zod validation schemas.
   - **Backend**: Modular Django 5 / Django REST Framework application exposing standardized RESTful JSON endpoints.
2. **Modular Monolith Backend**:
   - Clean bounded domains organized as distinct Django applications (`accounts`, `inventory`, `procurement`, `production`, `sales`, `finance`, and `core`).
   - Domain logic encapsulated within specialized service classes (`InventoryService`, `ProcurementService`, `ProductionService`, `SalesService`, `FinanceService`, `AuditLogger`).
   - Views remain lightweight controllers responsible for protocol translation, validation, permissions, and serialization.
3. **Database-Driven Concurrency & Consistency**:
   - Double-entry stock ledger: Every balance change on `Stock` is accompanied by an immutable `StockTransaction`.
   - Strict transactional row locks (`select_for_update()`) inside `@transaction.atomic` blocks to prevent race conditions and stock drift.
   - Check constraints (`CHECK (quantity_on_hand >= 0)`) implemented at the database level to ensure negative inventory is impossible.

---

## 2. System Architecture Diagram

```
+-----------------------------------------------------------------------------------+
|                                  USER CLIENT                                      |
|    Web Browser (Chrome, Firefox, Safari, Edge) / Responsive Mobile Viewport       |
+------------------------------------------+----------------------------------------+
                                           | HTTP / HTTPS (Port 80 / 443)
                                           v
+-----------------------------------------------------------------------------------+
|                           REVERSE PROXY & GATEWAY (NGINX)                         |
|  - TLS Termination & Security Headers (HSTS, CSP, X-Frame-Options)                |
|  - Static Asset Caching (/staticfiles/, /media/, gzip compression)                |
|  - Upstream Routing & Reverse Proxying                                            |
+--------------------+---------------------------------------------+----------------+
                     |                                             |
     /api/*, /admin/*|                                             | /* (SPA)
                     v                                             v
+----------------------------------------+    +-------------------------------------+
|        APPLICATION BACKEND             |    |          FRONTEND SPA               |
|      (Gunicorn + Django REST)          |    |     (React 18 + Vite Static Nginx)  |
|                                        |    |                                     |
|  +----------------------------------+  |    |  +-------------------------------+  |
|  |     Middleware & Security        |  |    |  |     React Router (24 Pages)   |  |
|  |  - JWT Authentication            |  |    |  |  - Protected Route Guards     |  |
|  |  - Rate Throttling               |  |    |  |  - Role-Based Navigation      |  |
|  |  - CORS & Audit Logging          |  |    |  +-------------------------------+  |
|  +----------------------------------+  |    |  +-------------------------------+  |
|  |       Domain Service Layer       |  |    |  |       Central Axios Client    |  |
|  |  - InventoryService              |  |    |  |  - JWT Interceptor / Refresh  |  |
|  |  - ProcurementService            |  |    |  |  - Error Handlers             |  |
|  |  - ProductionService             |  |    |  +-------------------------------+  |
|  |  - SalesService                  |  |    |  +-------------------------------+  |
|  |  - FinanceService                |  |    |  |   Recharts / Hook-Form / Zod  |  |
|  |  - AuditLogger                   |  |    +-------------------------------------+
|  +----------------------------------+  |
|  |     Django ORM & Model Layer     |  |
|  |  - 30 Application Tables         |  |
|  |  - Check & Unique Constraints    |  |
|  |  - select_for_update() Locks     |  |
|  +----------------------------------+  |
+--------------------+-------------------+
                     | TCP / Port 5432
                     v
+-----------------------------------------------------------------------------------+
|                           PRIMARY DATABASE (PostgreSQL 15)                        |
|  - ACID Compliant Engine with B-Tree Indexes on Foreign Keys and Query Columns    |
|  - Check Constraints (quantity >= 0, scrap <= 100, discounts <= 100)              |
|  - Persistent Storage Volume (`erp_postgres_data`)                                 |
+-----------------------------------------------------------------------------------+
```

---

## 3. Modular Monolith Domain Boundaries

| Module | Core Models | Primary Service | Key Responsibilities |
| :--- | :--- | :--- | :--- |
| **`accounts`** | `User`, `Group`, `Employee`, `ActivityLog` | `AuditLogger` | Authentication, JWT token issuance, Group-based RBAC, audit trails. |
| **`inventory`** | `Category`, `Product`, `Warehouse`, `Stock`, `StockTransaction` | `InventoryService` | Product catalog, multi-warehouse stock balances, atomic additions/deductions, low-stock notifications. |
| **`procurement`** | `Supplier`, `PurchaseOrder`, `PurchaseOrderItem`, `GoodsReceipt`, `GoodsReceiptItem`, `SupplierPayment` | `ProcurementService` | Supplier management, PO authoring & approval, partial/full GRN intake into inventory, supplier settlement. |
| **`production`** | `BillOfMaterial`, `BOMItem`, `ProductionOrder`, `MaterialConsumption`, `ProductionOutput`, `QualityCheck` | `ProductionService` | BOM formulation, material reservation, production execution, automatic raw material deduction, QC inspection, finished goods intake. |
| **`sales`** | `Customer`, `SalesOrder`, `SalesOrderItem`, `Delivery`, `DeliveryItem`, `Invoice`, `Payment` | `SalesService` | Customer accounts, order management, stock availability verification, dispatch delivery, invoicing, payment receipts. |
| **`finance`** | `Expense`, `Notification` | `FinanceService` | Plant overhead expenses, financial reporting (revenue, COGS, gross profit), low-stock alert notifications. |
| **`core`** | System config, health checks | Custom middleware & exception handler | Standardized API envelop (`success`, `data`, `errors`), centralized exceptions, pagination, health monitoring. |

---

## 4. Cross-Cutting Engineering Standards
1. **Financial & Numerical Precision**:
   - All currencies and inventory balances are stored in `DecimalField(max_digits=15, decimal_places=4)` or `DecimalField(max_digits=12, decimal_places=2)`. Floating-point types are strictly forbidden.
2. **Authentication & Token Lifecycle**:
   - Stateless JWT tokens (`access` token lifetime: 15 minutes; `refresh` token lifetime: 7 days).
   - Refresh token rotation with immediate blacklisting of rotated tokens.
3. **Database Performance & N+1 Prevention**:
   - All ViewSets mandate `select_related` for Foreign Keys and `prefetch_related` for reverse relations and Many-to-Many lookups.
   - Standard paginator caps result sets at 25 items per request.

