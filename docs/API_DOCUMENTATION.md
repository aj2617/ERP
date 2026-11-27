# REST API SPECIFICATION
## Smart Manufacturing ERP (Phase 5 Baseline)

**Base URL:** `/api/v1`  
**Authentication Header:** `Authorization: Bearer <access_token>`  
**Response Format:** `application/json`  
**Pagination Default:** `page_size=25` (max: 100)  

---

## 1. Global Standard Response Format

### Standard Success Response
```json
{
  "success": true,
  "message": "Operation completed successfully.",
  "data": { ... }
}
```

### Standard Error Response
```json
{
  "success": false,
  "status_code": 400,
  "message": "Validation failed. Please correct the submitted data.",
  "errors": {
    "field_name": ["Specific error description."]
  }
}
```

---

## 2. Authentication & Accounts API

| Method | Endpoint | Description | Permitted Roles |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/login/` | Issue JWT access & refresh tokens (Throttled: 10/min) | Public |
| `POST` | `/api/v1/auth/logout/` | Blacklist refresh token | Authenticated |
| `POST` | `/api/v1/auth/refresh/` | Rotate access token | Public (Valid Refresh Token) |
| `GET` | `/api/v1/auth/me/` | Retrieve authenticated profile & assigned roles | Authenticated |
| `POST` | `/api/v1/auth/change-password/` | Update authenticated user password | Authenticated |
| `GET/POST`| `/api/v1/users/` | User administration & role assignment | **Admin** |
| `GET/PUT` | `/api/v1/employees/{id}/` | Employee profile management (IDOR protected) | Owner, **Manager**, **Admin** |
| `GET` | `/api/v1/audit-logs/` | System audit log & activity inspection | **Manager**, **Admin** |

---

## 3. Inventory Management API

| Method | Endpoint | Query Parameters | Description | Permitted Roles |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/inventory/categories/` | `search`, `ordering` | List product categories | Authenticated |
| `POST` | `/api/v1/inventory/categories/` | - | Create category | Inventory Staff, Manager, Admin |
| `GET` | `/api/v1/inventory/products/` | `type`, `category`, `is_active`, `search`, `ordering` | Master product catalog | Authenticated |
| `POST` | `/api/v1/inventory/products/` | - | Create product | Inventory Staff, Manager, Admin |
| `GET` | `/api/v1/inventory/products/low-stock/` | `page` | **Low-Stock Alert Trigger** (Stock <= Min Level) | Authenticated |
| `GET` | `/api/v1/inventory/warehouses/` | `type`, `is_active`, `search` | Physical warehouse depots | Authenticated |
| `POST` | `/api/v1/inventory/warehouses/` | - | Register warehouse | Inventory Staff, Manager, Admin |
| `GET` | `/api/v1/inventory/stocks/` | `product`, `warehouse`, `search` | Live stock balances across plants | Authenticated |
| `GET` | `/api/v1/inventory/stock-transactions/` | `product`, `warehouse`, `type`, `search` | **Immutable Stock Ledger** | Authenticated |

---

## 4. Procurement Management API

| Method | Endpoint | Description | Permitted Roles |
| :--- | :--- | :--- | :--- |
| `GET/POST`| `/api/v1/procurement/suppliers/` | Manage vendor directory | Purchase Staff, Manager, Admin |
| `GET` | `/api/v1/procurement/purchase-orders/` | List POs (`?status=DRAFT,APPROVED,COMPLETED`) | Authenticated |
| `POST` | `/api/v1/procurement/purchase-orders/` | Draft new purchase order with line items | Purchase Staff, Manager, Admin |
| `POST` | `/api/v1/procurement/purchase-orders/{id}/approve/` | **Approve Purchase Order** | **Manager**, **Admin** |
| `POST` | `/api/v1/procurement/purchase-orders/{id}/receive/` | **Partial/Full Goods Intake** (Increments Stock) | Inventory Staff, Manager, Admin |
| `GET` | `/api/v1/procurement/goods-receipts/` | Historical Goods Receipt Notes (GRN) | Authenticated |
| `GET/POST`| `/api/v1/procurement/supplier-payments/` | Record payment disbursement against PO | **Manager**, **Admin** |

---

## 5. Production Management API

| Method | Endpoint | Description | Permitted Roles |
| :--- | :--- | :--- | :--- |
| `GET/POST`| `/api/v1/production/boms/` | Manage Bills of Materials (BOM) & recipes | Production Staff, Manager, Admin |
| `GET` | `/api/v1/production/boms/{id}/calculate/?quantity=N` | **BOM Explosion:** calculates materials & estimated costs | Authenticated |
| `GET` | `/api/v1/production/boms/{id}/check-availability/?quantity=N`| Verifies warehouse stock sufficiency for production run | Authenticated |
| `GET/POST`| `/api/v1/production/production-orders/` | Create and filter work orders (`?status=...`) | Production Staff, Manager, Admin |
| `POST` | `/api/v1/production/production-orders/{id}/start/` | **Start Assembly:** atomically deducts raw materials from warehouse | Production Staff, Manager, Admin |
| `POST` | `/api/v1/production/production-orders/{id}/complete/`| **Complete Assembly:** logs output batch & queues for QC | Production Staff, Manager, Admin |
| `POST` | `/api/v1/production/production-orders/{id}/inspect/` | **Quality Inspection:** increases finished stock for passed items | Production Staff, Manager, Admin |
| `GET` | `/api/v1/production/production-orders/{id}/cost/` | **Production Cost Breakdown:** actual consumed material costs | Authenticated |
| `GET` | `/api/v1/production/production-orders/summary/` | Plant-wide production metrics, order breakdown & QC rates | Authenticated |
| `GET` | `/api/v1/production/consumptions/` | Historical raw material consumption records | Authenticated |
| `GET` | `/api/v1/production/outputs/` | Historical batch output logs | Authenticated |
| `GET` | `/api/v1/production/quality-checks/` | Historical inspection records and rejection logs | Authenticated |

---

## 6. Sales Management API

| Method | Endpoint | Description | Permitted Roles |
| :--- | :--- | :--- | :--- |
| `GET/POST`| `/api/v1/sales/customers/` | Customer directory (`?search=...`, credit limits) | Sales Staff, Manager, Admin |
| `GET` | `/api/v1/sales/customers/{id}/outstanding/` | **Customer Balance:** calculates cumulative unpaid receivables | Authenticated |
| `GET/POST`| `/api/v1/sales/sales-orders/` | Create and filter Sales Orders (`?status=...`, `?customer=...`) | Sales Staff, Manager, Admin |
| `GET` | `/api/v1/sales/sales-orders/{id}/availability/` | Checks finished goods stock availability for order items | Authenticated |
| `POST` | `/api/v1/sales/sales-orders/{id}/confirm/` | **Confirm Sales Order:** transitions DRAFT -> CONFIRMED | Sales Staff, Manager, Admin |
| `POST` | `/api/v1/sales/sales-orders/{id}/dispatch/` | **Dispatch Delivery:** partial/full delivery; deducts finished goods | Sales Staff, Manager, Admin |
| `POST` | `/api/v1/sales/sales-orders/{id}/invoice/` | **Generate Invoice:** creates invoice with tax rate calculation | Sales Staff, Manager, Admin |
| `GET` | `/api/v1/sales/sales-orders/summary/` | Sales metrics, revenue, cash collected, outstanding balance | Authenticated |
| `GET` | `/api/v1/sales/deliveries/` | Historical dispatch and shipping tracking records | Authenticated |
| `GET` | `/api/v1/sales/invoices/` | Accounts receivable invoices (`?status=UNPAID,PAID`) | Authenticated |
| `POST` | `/api/v1/sales/invoices/{id}/pay/` | **Record Customer Payment:** settles or partially pays invoice | **Manager**, **Admin** |
| `GET` | `/api/v1/sales/payments/` | Customer payment collection ledger | **Manager**, **Admin** |

---

## 7. Basic Finance & Analytics API

| Method | Endpoint | Query Parameters | Description | Permitted Roles |
| :--- | :--- | :--- | :--- | :--- |
| `GET/POST`| `/api/v1/finance/expenses/` | `category`, `start_date`, `end_date` | Record and track operational cash outflows | **Manager**, **Admin** |
| `GET` | `/api/v1/finance/expenses/summary/` | `start_date`, `end_date` | Aggregates expenses by category | **Manager**, **Admin** |
| `GET` | `/api/v1/finance/expenses/profit-and-loss/` | `start_date`, `end_date` | **Real-Time P&L:** Revenue, COGS, Gross Profit, Expenses, Net Profit & Margin | **Manager**, **Admin** |
| `GET` | `/api/v1/finance/notifications/` | - | Operational notifications (IDOR protected) | Authenticated |

---

## 8. Order-to-Cash & P&L Workflow Payload Guide

### Step 1: Create Sales Order (With Credit Limit Check)
```http
POST /api/v1/sales/sales-orders/
Content-Type: application/json
Authorization: Bearer <sales_staff_token>

{
  "customer": 1,
  "order_date": "2026-11-13",
  "items": [
    {
      "product": 6,
      "quantity_ordered": "4.0000",
      "unit_price": "850.00",
      "discount_percentage": "5.00"
    }
  ]
}
```
**Response (201 Created):**
```json
{
  "id": 1,
  "so_number": "SO-202611-A1B2C3",
  "customer_name": "Modern Living Interiors Retail Ltd.",
  "status": "DRAFT",
  "total_amount": "3230.00",
  "items": [
    {
      "id": 1,
      "product_sku": "FURN-DT-OAK",
      "quantity_ordered": "4.0000",
      "quantity_delivered": "0.0000",
      "remaining_to_deliver": "4.0000",
      "unit_price": "850.00",
      "discount_percentage": "5.00",
      "subtotal": "3230.00"
    }
  ]
}
```

### Step 2: Confirm Order & Dispatch Partial Delivery
```http
POST /api/v1/sales/sales-orders/1/confirm/
Authorization: Bearer <sales_staff_token>
```
*Transitions status to `CONFIRMED`.*

Now dispatch partial shipment (2 out of 4 tables):
```http
POST /api/v1/sales/sales-orders/1/dispatch/
Content-Type: application/json
Authorization: Bearer <sales_staff_token>

{
  "dispatch_warehouse": 2,
  "delivery_date": "2026-11-13",
  "tracking_number": "TRACK-FEDEX-9988",
  "items": [
    {
      "so_item": 1,
      "quantity_delivered": "2.0000"
    }
  ]
}
```
*System Execution:*
- Atomically decrements finished goods stock in Warehouse 2 (-2.0000).
- Appends `StockTransaction` (`SALES_DISPATCH`).
- Creates `Delivery` and `DeliveryItem` records.
- Order status becomes `PROCESSING`.

### Step 3: Generate Invoice & Customer Payment
```http
POST /api/v1/sales/sales-orders/1/invoice/
Content-Type: application/json
Authorization: Bearer <sales_staff_token>

{
  "tax_rate": "8.00",
  "due_days": 30
}
```
**Response (201 Created):**
```json
{
  "id": 1,
  "invoice_number": "INV-202611-X1Y2Z3",
  "subtotal": "3230.00",
  "tax_amount": "258.40",
  "total_amount": "3488.40",
  "paid_amount": "0.00",
  "payment_status": "UNPAID"
}
```

Customer makes partial payment:
```http
POST /api/v1/sales/invoices/1/pay/
Content-Type: application/json
Authorization: Bearer <manager_token>

{
  "amount": "1500.00",
  "payment_method": "BANK_TRANSFER",
  "transaction_reference": "WIRE-CUST-8831"
}
```
*Invoice `paid_amount = 1500.00`, `payment_status = 'PARTIALLY_PAID'`, remaining balance = `$1,988.40`.*

### Step 4: Real-Time Profit and Loss Summary
```http
GET /api/v1/finance/expenses/profit-and-loss/
Authorization: Bearer <manager_token>
```
**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "total_revenue": "3488.40",
    "cost_of_goods_sold": "1276.00",
    "gross_profit": "2212.40",
    "operating_expenses": "700.00",
    "net_profit": "1512.40",
    "net_profit_margin_percentage": "43.36",
    "expense_categories": {
      "UTILITY": "200.00",
      "RENT": "500.00",
      "MAINTENANCE": "0.00",
      "SALARY": "0.00",
      "LOGISTICS": "0.00",
      "GENERAL": "0.00"
    }
  }
}
```
