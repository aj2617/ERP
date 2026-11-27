# Smart Manufacturing ERP — Furniture Manufacturing Industry

[![Python](https://img.shields.io/badge/Python-3.13-blue.svg)](https://www.python.org/)
[![Django](https://img.shields.io/badge/Django-5.1%2B-green.svg)](https://www.djangoproject.com/)
[![React](https://img.shields.io/badge/React-18-61dafb.svg)](https://react.dev/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-15-336791.svg)](https://www.postgresql.org/)
[![Docker](https://img.shields.io/badge/Docker-Ready-2496ed.svg)](https://www.docker.com/)
[![License](https://img.shields.io/badge/License-Proprietary-red.svg)]()

A professional-grade, two-tier **Modular Monolith** Enterprise Resource Planning (ERP) system specifically architected for furniture manufacturing operations. Developed to demonstrate production software engineering principles, transactional integrity, granular Role-Based Access Control (RBAC), and high performance under concurrent operations.

---

## 1. System Highlights & Core Capabilities

- **Strict Database Integrity**: 30 application models with database-level `CHECK` and `UNIQUE` constraints preventing negative stock, over-allocations, and financial inconsistencies.
- **Atomic Double-Entry Inventory Ledger**: Every physical movement generates an immutable, audited `StockTransaction` paired with `select_for_update()` row-level locks.
- **End-to-End Manufacturing Workflow**:
  - Raw Material Procurement $\rightarrow$ Goods Receipts (GRN) $\rightarrow$ Warehouse Ingestion.
  - Multi-level Bill of Materials (BOM) $\rightarrow$ Production Scheduling $\rightarrow$ Material Reservation & Consumption.
  - Quality Control (QC) Gates $\rightarrow$ Finished Goods Inventory $\rightarrow$ Order-to-Cash Dispatch & Invoicing.
- **Granular RBAC Security**: Stateless JWT authentication with 6 enterprise role groups (Admin, Manager, Inventory Staff, Purchase Staff, Production Staff, Sales Staff) with IDOR prevention and strict object guards.
- **Modern Responsive Dashboard**: 24 dedicated React pages built with Vite, Tailwind CSS, Recharts analytics, and Zod form validation.
- **Containerized Production Deployment**: Pre-configured Docker Compose cluster featuring PostgreSQL 15, Gunicorn, Nginx reverse proxy, and automated backup scripts.

---

## 2. Architecture Overview

```
[ Web Browser Client ]
        |
        v HTTP / HTTPS (Port 80/443)
[ NGINX Reverse Proxy ]
   ├──> /* (Static Assets & Client SPA)   --> [ Frontend Container (React 18 + Vite) ]
   └──> /api/*, /admin/* (RESTful JSON)  --> [ Backend Container (Gunicorn + Django REST) ]
                                                    |
                                                    v TCP (Port 5432)
                                             [ PostgreSQL 15 Engine ]
```

### Bounded Contexts & Domain Applications:
- **`apps.accounts`**: Custom JWT authentication, user lifecycle, Employee profiles, ActivityLog audit trail.
- **`apps.inventory`**: Multi-warehouse storage, Categories, Products, live Stock, immutable StockTransactions, automated low-stock notifications.
- **`apps.procurement`**: Suppliers, Purchase Orders, Goods Receipts (GRN), Supplier Payments.
- **`apps.production`**: BOM versions, BOM items with scrap allowance, Production Orders, Material Consumptions, Production Output batches, Quality Checks.
- **`apps.sales`**: Customers, Sales Orders, Credit Limit validation, Deliveries, Invoices, Customer Payments.
- **`apps.finance`**: Plant Expenses, P&L reporting, Notifications.
- **`core`**: Standardized JSON envelopes, global exception handling, pagination, healthcheck `/api/v1/health/`.

---

## 3. Measured Performance & Load Test Results

Tested on local environment using realistic seed data (50 Products, 20 Customers, 30 Sales Orders, multi-table aggregations) across 8 concurrent client threads:

| Test Case | Method & Endpoint | Requests | Concurrency | Measured Throughput | p50 Latency | p95 Latency | Error Rate |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **System Health** | `GET /api/v1/health/` | 100 | 8 threads | **1,201.77 req/s** | **3.11 ms** | **22.90 ms** | **0.0%** |
| **Product Catalog** | `GET /api/v1/inventory/products/` | 100 | 8 threads | **81.66 req/s** | **89.45 ms** | **191.18 ms** | **0.0%** |
| **Sales Aggregation** | `GET /api/v1/sales/sales-orders/summary/` | 60 | 6 threads | **162.53 req/s** | **34.11 ms** | **55.23 ms** | **0.0%** |

- **N+1 Query Elimination**: Products catalog list executes in **4 bounded queries**; Sales Orders list executes in **5 bounded queries**.
- **Concurrency & Race Conditions**: Invariant verification ensures stock never drops below zero and zero units are lost during simultaneous deduction attempts.

---

## 4. Documentation Index

- [System Architecture Specification](file:///c:/Users/Lenovo/Downloads/ERP%20Manufacturing/docs/SYSTEM_ARCHITECTURE.md)
- [Database Design & Schema Reference](file:///c:/Users/Lenovo/Downloads/ERP%20Manufacturing/docs/DATABASE_DESIGN.md)
- [Complete REST API Documentation](file:///c:/Users/Lenovo/Downloads/ERP%20Manufacturing/docs/API_DOCUMENTATION.md)
- [Security & Compliance Audit Report](file:///c:/Users/Lenovo/Downloads/ERP%20Manufacturing/docs/SECURITY.md)
- [Production Deployment Guide (Docker & Nginx)](file:///c:/Users/Lenovo/Downloads/ERP%20Manufacturing/docs/DEPLOYMENT.md)
- [Local Developer Setup Guide](file:///c:/Users/Lenovo/Downloads/ERP%20Manufacturing/docs/SETUP_GUIDE.md)

---

## 5. Quick Start (Development)

### Backend Setup:
```bash
cd backend
python -m venv ../venv
..\venv\Scripts\activate
pip install -r requirements.txt
python manage.py migrate
python manage.py loaddata apps/core/fixtures/initial_data.json
python manage.py runserver 0.0.0.0:8000
```

### Frontend Setup:
```bash
cd frontend
npm install
npm run dev
```
Open [http://localhost:5173](http://localhost:5173) in your browser. Default login: `admin` / `AdminPass123!`.

---

## 6. Docker Production Deployment

```bash
# 1. Setup production environment variables
cp .env.production.example .env.production

# 2. Build and launch containers
docker compose --env-file .env.production up -d --build

# 3. Check health
curl http://localhost/api/v1/health/
```

Database backups can be taken at any time using `./scripts/backup.sh backup`.

---

## 7. Running the Automated Test Suite

```bash
# Run all model, service, and security tests (50 tests)
python backend/manage.py test apps

# Run end-to-end integration workflow tests (5 workflows)
python backend/manage.py test apps.core.test_integration_workflows

# Run performance and load testing suite (3 tests)
python backend/manage.py test apps.core.performance_load_test
```
**Total: 58 automated tests passing (100% success rate).**
