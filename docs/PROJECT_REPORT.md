# Project Report: Smart Manufacturing ERP System
**Case Study Implementation: Bengal Timber & Furniture Ltd.**

---

## 1. Declaration

I/We hereby declare that the project work entitled **"Smart Manufacturing ERP System"** is an authentic record of work carried out for the design, development, testing, and containerization of an enterprise resource planning web application. All system architecture, backend business logic, database schemas, frontend interfaces, automated tests, and deployment configurations presented in this report have been implemented and verified as part of this project.

- **Project Title:** Smart Manufacturing ERP System
- **Repository:** https://github.com/aj2617/ERP
- **Date:** November 2026

---

## 2. Abstract

Small and medium-scale manufacturing enterprises—particularly custom furniture and timber manufacturers—often rely on disconnected spreadsheets, paper challans, and manual stock registers. This fragmentation causes inventory discrepancies, unmonitored raw material shortages during production, delayed procurement, unverified customer credit exposure, and inaccurate financial reporting.

This project delivers a full-stack **Smart Manufacturing ERP System** tailored for manufacturing operations (*Bengal Timber & Furniture Ltd.*), built with **Django REST Framework**, **PostgreSQL**, **React (Vite)**, **Tailwind CSS**, and **Docker/Nginx**. The platform unifies six core operational modules—**Accounts & RBAC**, **Inventory & Warehousing**, **Procurement**, **Production & Quality Control**, **Sales & Delivery**, and **Finance & Reporting**—under a single transactional workflow. Key engineering highlights include atomic row-level stock locking (`select_for_update`), Make-to-Order (MTO) linkage between Sales Orders and Production Orders, multi-worker database-backed idempotency middleware, Bangladeshi Taka (`৳` / BDT) localization, printable PDF Challans/Invoices/POs, and automated backend, load, and Playwright real-browser E2E testing.

---

## 3. Table of Contents

1. [Declaration](#1-declaration)
2. [Abstract](#2-abstract)
3. [Table of Contents](#3-table-of-contents)
4. [Problem Statement](#4-problem-statement)
5. [Objectives](#5-objectives)
6. [System Scope & Functional Modules](#6-system-scope--functional-modules)
7. [System Architecture & Technology Stack](#7-system-architecture--technology-stack)
8. [Database Design & Transactional Integrity](#8-database-design--transactional-integrity)
9. [Security, Access Control & Reliability](#9-security-access-control--reliability)
10. [Testing, Performance & Verification](#10-testing-performance--verification)
11. [Deployment & Containerization](#11-deployment--containerization)
12. [Expected Outcomes](#12-expected-outcomes)
13. [Future Development](#13-future-development)
14. [Conclusion](#14-conclusion)

---

## 4. Problem Statement

Manufacturing businesses managing raw materials, multi-stage assembly, and wholesale/retail distribution face several recurring operational bottlenecks:

1. **Inventory & Stock Synchronization Gaps:** Manual stock updates lead to overselling finished goods, double-deducting materials, or failing to detect low-stock thresholds before production begins.
2. **Disconnected Make-to-Order (MTO) Tracking:** Without direct linkage between customer Sales Orders, Bill of Materials (BOM), and Production Orders, custom manufacturing jobs require manual follow-up and lack real-time progress visibility.
3. **Concurrency & Race Conditions:** Simultaneous dispatches, goods receipts, or production completions in multi-user environments can corrupt stock balances if database transactions are not atomically locked.
4. **Fragmented Procurement & Supplier Accountability:** Purchase Orders (POs), Goods Receipts (GRNs), and Supplier Payments are often tracked separately, causing unverified receipts or missed payable balances.
5. **Financial & Tax Blind Spots:** Without automated linkage between Sales Invoices, Customer Payments, Procurement Costs, and Operational Expenses, management lacks real-time Profit & Loss (P&L) visibility.
6. **Weak Auditability & Role Isolation:** Uncontrolled access to sensitive financial, user-management, or approval actions increases operational risk.

---

## 5. Objectives

The primary objectives of the Smart Manufacturing ERP System are:

- **Unified End-to-End Workflow:** Integrate Procurement → Inventory → Production → Quality Control → Sales → Finance into one cohesive web platform.
- **Data Integrity & Concurrency Safety:** Enforce atomic database transactions (`transaction.atomic` + `select_for_update`) so stock levels, ledger entries, and invoice balances remain consistent under concurrent load.
- **Make-to-Order & BOM Automation:** Support multi-level Bill of Materials (BOM) costing, pre-production material availability checks, and direct linkage from Sales Orders to Production Orders and assigned staff.
- **Role-Based Access Control (RBAC) & Auditability:** Restrict endpoints and UI workspaces by role (`Admin`, `Manager`, `Inventory Staff`, `Purchase Staff`, `Production Staff`, `Sales Staff`) and log critical actions in an immutable audit trail.
- **Localized Business Usability:** Provide full Bangladeshi Taka (`৳` / BDT) currency formatting, printable commercial documents (PO, Delivery Challan, Commercial Invoice), CSV exports, and live workflow progress steppers.
- **Production-Ready Deployment:** Package the complete stack (PostgreSQL, Django + Gunicorn, React + Vite, Nginx) using Docker Compose with automated test and load verification.

---

## 6. System Scope & Functional Modules

The ERP system is organized into six modular Django apps and corresponding React workspaces:

1. **Accounts & Administration (`apps.accounts`)**
   - JWT authentication (`/api/v1/auth/login/`, token refresh), user & employee management, role-group assignment, in-app notifications, and system-wide Audit Logs.
2. **Inventory & Warehousing (`apps.inventory`)**
   - Product catalog (`RAW_MATERIAL` and `FINISHED_GOOD`), product categories, multi-warehouse management, live stock tracking (on-hand, reserved, available), low-stock alerts, and an immutable Stock Ledger.
3. **Procurement (`apps.procurement`)**
   - Supplier directory, Purchase Order lifecycle (`DRAFT` → `APPROVED` → `PARTIAL` → `RECEIVED` / `CANCELLED`), Goods Receipt Notes (GRN) with automatic warehouse stock addition, and Supplier Payment tracking (`BANK_TRANSFER`, `BKASH`, `NAGAD`, `CHEQUE`, `CASH`, `CARD`).
4. **Production & Quality Control (`apps.production`)**
   - Bill of Materials (BOM) formulation with scrap-percentage calculation and unit cost estimation, Production Orders with optional Sales Order & staff assignment (`DRAFT` → `IN_PROGRESS` → `COMPLETED` / `CANCELLED`), live raw-material availability check, and inline Quality Control (QC) inspection logging (`PASSED` / `FAILED` / `REWORK`).
5. **Sales & Distribution (`apps.sales`)**
   - Customer directory with credit-limit enforcement, Sales Order lifecycle (`DRAFT` → `CONFIRMED` → `PROCESSING` → `DELIVERED` → `INVOICED` / `CANCELLED`), partial/full Delivery Dispatch with automatic finished-goods deduction, Commercial Invoice generation, and Customer Payment collection.
6. **Finance & Reporting (`apps.finance`)**
   - Operational Expense logging, centralized incoming/outgoing Payment reconciliation, and live Profit & Loss (P&L) & executive KPI reporting.

---

## 7. System Architecture & Technology Stack

The application follows a decoupled **Client–Server–Proxy** architecture:

```text
+-------------------+        HTTP/HTTPS        +------------------------+
|   React + Vite    | <----------------------> |    Nginx Reverse       |
|   SPA (Tailwind)  |                          |    Proxy (Port 80)     |
+-------------------+                          +-----------+------------+
                                                           |
                                               /api/v1/*   |   Static / SPA
                                                           v
+-------------------+       psycopg2 / ORM     +------------------------+
|  PostgreSQL 15/19 | <----------------------> |  Django REST Framework |
|   (smart_mfg_erp) |                          |  + Gunicorn (4 workers)|
+-------------------+                          +------------------------+
```

| Layer | Technologies Used |
| :--- | :--- |
| **Frontend** | React, Vite 6, React Router, Tailwind CSS, Axios, Recharts/D3, Lucide Icons |
| **Backend** | Python 3.13, Django, Django REST Framework (DRF), SimpleJWT, Gunicorn |
| **Database** | PostgreSQL (primary relational store + `django_cache_table` for shared cache) |
| **Containerization & Proxy** | Docker, Docker Compose, Nginx (`nginx:alpine`) |
| **Testing & QA** | Django `TransactionTestCase` / `APIClient`, Playwright Real-Browser E2E |

---

## 8. Database Design & Transactional Integrity

PostgreSQL serves as the single source of truth across all six modules. Key design safeguards include:

- **Atomic Stock Movements:** All inventory additions (GRN receipt, Production completion) and deductions (Production material consumption, Sales delivery dispatch) execute inside `@transaction.atomic` blocks using `select_for_update()` to prevent race conditions.
- **Immutable Audit & Stock Ledgers:** Every stock movement writes a ledger entry recording quantity delta, reference document, warehouse, and timestamp; critical administrative/business actions write to `ActivityLog`.
- **Database-Level Constraints:** Positive quantity checks, unique SKU/code constraints, and foreign-key protections prevent orphan records (e.g., customers or suppliers with active orders/invoices cannot be deleted).

---

## 9. Security, Access Control & Reliability

- **JWT Authentication & Role Permissions:** Custom DRF permission classes (`CanManageInventory`, `CanManageProcurement`, `CanManageProduction`, `CanManageSales`, `CanManageFinancialTransactions`, `IsAdminOrManager`) enforce least-privilege access per endpoint.
- **Multi-Worker Idempotency Middleware:** `IdempotencyMiddleware` caches `Idempotency-Key` responses in PostgreSQL (`DatabaseCache`) so duplicate POST/PUT/PATCH retries across multi-worker Gunicorn processes do not create duplicate orders or payments.
- **API Rate Throttling:** DRF throttling protects authentication and API endpoints against brute-force or burst abuse (`HTTP 429`).
- **Production Hardening:** `DEBUG = False`, configurable `ALLOWED_HOSTS` and `CORS_ALLOWED_ORIGINS`, `X_FRAME_OPTIONS = 'DENY'`, `SECURE_CONTENT_TYPE_NOSNIFF = True`, and rotating file logging.

---

## 10. Testing, Performance & Verification

The system was verified across unit, integration, security, performance, build, and real-browser E2E layers on PostgreSQL:

1. **Backend Automated Test Suite (`manage.py test apps`):**
   - **56/56 tests passed** covering models, workflows, RBAC security, integration flows, and stock concurrency.
2. **Performance & Load Benchmark (`apps.core.performance_load_test`):**
   - **Health Check (Public):** `54.12 req/s` | `p50: 112.56ms` | `p95: 317.03ms` | `0.0%` errors
   - **Products Catalog (Paginated):** `43.59 req/s` | `p50: 155.22ms` | `p95: 299.66ms` | `0.0%` errors
   - **Sales Orders Summary (Aggregation):** `45.24 req/s` | `p50: 112.73ms` | `p95: 227.68ms` | `0.0%` errors
   - **Concurrent Stock Deduction Test:** `6` successes, `4` rejections, exact remaining stock `10.0000` (zero oversell).
3. **Frontend Production Build (`npm run build`):**
   - Built cleanly in `13.10s` with `0` errors.
4. **Real-Browser Playwright E2E Suite (`npm run test:e2e`):**
   - **7/7 tests passed** (Admin Login & KPIs, `Ctrl+K` Global Search, Inventory Modal, Purchasing PO Modal, Production Material Check & SalesOrder/Staff Link, Sales Credit Preview, Finance BDT P&L & CSV Export).

---

## 11. Deployment & Containerization

The project is fully Dockerized via `docker-compose.yml` with four coordinated services:
- **`db` (`postgres:15-alpine`)**: Persistent PostgreSQL database with health checks.
- **`backend` (Python 3.13-slim + Gunicorn)**: Automatically runs `migrate`, `createcachetable`, `collectstatic`, and launches 4 Gunicorn workers.
- **`frontend` (Node 20-alpine build → `nginx:alpine`)**: Serves the compiled React SPA.
- **`nginx` (`nginx:alpine`)**: Reverse proxy on port `80` routing `/api/*` to `backend` and `/` to `frontend`.

To launch the entire stack in production mode:
```bash
docker compose up --build -d
```

---

## 12. Expected Outcomes

Deploying this Smart Manufacturing ERP System delivers measurable operational benefits:
- **Zero Stock Discrepancies:** Real-time, locked stock accounting eliminates manual tally errors and unrecorded material consumption.
- **Faster Order-to-Delivery Cycle:** Direct Sales Order → Production Order → Delivery Challan → Invoice tracking reduces lead times and manual follow-ups.
- **Controlled Credit & Cash Flow:** Automated customer credit checks, partial payment tracking, and live P&L dashboards give management immediate financial clarity in BDT (`৳`).
- **Audit-Ready Operations:** Every approval, dispatch, receipt, and payment is timestamped and attributed to an authenticated user.

---

## 13. Future Development

Potential enhancements for subsequent releases include:
1. **Barcode / QR Code Scanning:** Mobile-friendly scanning for rapid Goods Receipt (GRN) and Delivery Challan dispatch on the warehouse floor.
2. **Automated Reorder & MRP Scheduling:** Auto-generating draft Purchase Orders when raw material stock drops below `minimum_stock_level` or when Sales Orders trigger material shortages.
3. **Multi-Branch & Multi-Currency Support:** Supporting multiple factory plants and export currencies alongside BDT (`৳`).
4. **Celery + Redis Asynchronous Workers:** Offloading heavy PDF/Excel report exports, scheduled backups, and email/SMS alerts to background queues.
5. **AI Demand Forecasting:** Using historical sales and production trends to forecast seasonal raw material requirements.

---

## 14. Conclusion

The **Smart Manufacturing ERP System** successfully addresses the core operational, inventory, production, sales, and financial challenges of a modern manufacturing enterprise. By combining **Django REST Framework** and **PostgreSQL** with atomic transaction locking, a responsive **React/Tailwind** interface, comprehensive automated testing (**56 backend tests + 7 real-browser E2E tests**), and **Docker Compose** containerization, the platform provides a reliable, scalable, and production-ready foundation for end-to-end manufacturing management.
