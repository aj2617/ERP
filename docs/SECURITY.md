# SECURITY ARCHITECTURE & IMPLEMENTATION SPECIFICATION
## Smart Manufacturing ERP (Furniture Manufacturing Industry)

**Status:** IMPLEMENTED & VERIFIED  
**Authentication Standard:** JSON Web Tokens (JWT) via `djangorestframework-simplejwt`  
**Authorization Standard:** Django Groups RBAC + Object-Level Guards  
**Audit Logging:** Append-Only `accounts_activitylog` Ledger  

---

## 1. Authentication Architecture

The ERP system implements stateless token-based authentication using JSON Web Tokens (JWT). Client state is never retained in server-side session memory, ensuring horizontal scalability.

### Token Lifecycle & Configuration
- **Access Tokens:**
  - Lifespan: **15 minutes**.
  - Header Scheme: `Authorization: Bearer <access_token>`.
  - Signature Algorithm: HMAC-SHA256 (`HS256`).
- **Refresh Tokens:**
  - Lifespan: **7 days**.
  - Token Rotation: Enabled (`ROTATE_REFRESH_TOKENS = True`). When a new access token is requested, a new refresh token is issued.
  - Token Blacklisting: Enabled (`BLACKLIST_AFTER_ROTATION = True`).
- **Logout Invalidation:**
  - Handled via `POST /api/v1/auth/logout/`.
  - The submitted refresh token is explicitly recorded in `rest_framework_simplejwt.token_blacklist` (`BlacklistedToken`), preventing any future usage.

### Password Security & Hashing
- Passwords are validated using Django's built-in `AUTH_PASSWORD_VALIDATORS`:
  - `UserAttributeSimilarityValidator`
  - `MinimumLengthValidator` (min length: 8 characters)
  - `CommonPasswordValidator`
  - `NumericPasswordValidator`
- Hashed using PBKDF2 with SHA-256 (or Argon2 where enabled) with unique cryptographic salts. Passwords are never stored in plain text or logged in audit trails.

---

## 2. Role-Based Access Control (RBAC) Matrix

Roles are implemented using Django's built-in `auth_group` system. No redundant role tables exist.

### System Roles
1. **Admin:** Full system control, user provisioning, role assignments, system-wide configuration, and audits.
2. **Manager:** Plant-level oversight, production scheduling, PO approvals, financial authorizations, stock adjustments.
3. **Inventory Staff:** Warehouse operations, material receipts (GRN), physical movements, stock counting, dispatch execution.
4. **Purchase Staff:** Supplier management, purchase requisition creation, supplier payment drafting.
5. **Production Staff:** BOM inspection, work order execution, raw material consumption, output logging, quality control.
6. **Sales Staff:** Customer relations, sales order placement, delivery tracking, billing/invoice generation.

### Domain Authorization Matrix

| Endpoint Domain | Safe (GET/HEAD) | Admin | Manager | Inventory | Purchase | Production | Sales |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `/api/v1/users/` | Authenticated | **CRUD** | None | None | None | None | None |
| `/api/v1/employees/` | Own profile | **CRUD** | **CRUD** | Own profile | Own profile | Own profile | Own profile |
| `/api/v1/audit-logs/` | None | **Read** | **Read** | None | None | None | None |
| `/api/v1/inventory/products/` | All Staff | **CRUD** | **CRUD** | **CRUD** | Read-Only | Read-Only | Read-Only |
| `/api/v1/inventory/stocks/` | All Staff | **CRUD** | **CRUD** | **CRUD** | Read-Only | Read-Only | Read-Only |
| `/api/v1/finance/expenses/` | Manager+ | **CRUD** | **CRUD** | None | None | None | None |
| `/api/v1/finance/stock-adjustments/` | Manager+ | **CRUD** | **CRUD** | Create/View | None | None | None |

---

## 3. Defense-in-Depth Security Controls

### 1. Backend Permission Enforcement
Client-side UI permissions are treated strictly as user-experience conveniences. Every REST endpoint enforces authorization in Django REST Framework:
- `IsAdminRole`: Verifies `user.is_superuser` or membership in group `'Admin'`.
- `IsManagerRole`: Verifies membership in `['Admin', 'Manager']`.
- `CanManageInventory`: Blocks write operations (`POST`, `PUT`, `PATCH`, `DELETE`) from non-warehouse staff (e.g., Sales Staff and Production Staff).
- `CanManageFinancialTransactions`: Blocks financial mutations from non-managerial staff.

### 2. Insecure Direct Object Reference (IDOR) Protection
- **Object-Level Permissions:** Handled by `IsOwnerOrAdminManager`. Non-administrative users can only access entities where `obj.user == request.user` or `obj.recipient == request.user`.
- **Queryset Scoping:** List and detail views dynamically filter database queries at the ORM layer (`get_queryset()` returns `filter(user=request.user)` for standard staff). Attempting to guess another user's ID yields `404 Not Found` or `403 Forbidden`.

### 3. Rate Limiting & Throttling
Sensitive authentication endpoints enforce throttling via DRF's `ScopedRateThrottle`:
- Login Endpoint (`/api/v1/auth/login/`): **10 requests per minute** (`throttle_scope = 'login'`).
- Sensitive operations: **30 requests per minute**.
- General authenticated user calls: **1,000 requests per day**.
- Anonymous calls: **100 requests per day**.

### 4. Sanitized API Error Handling
A centralized exception handler (`core.exceptions.custom_exception_handler`) catches all API exceptions and internal errors:
- Returns standardized JSON:
  ```json
  {
    "success": false,
    "status_code": 403,
    "message": "You do not have permission to perform this action.",
    "errors": { "detail": "..." }
  }
  ```
- Prevents leaking SQL query traces, server paths, database credentials, or framework internals in HTTP 500 scenarios.

### 5. Centralized Audit Logging
The `AuditLogger` service (`apps.accounts.services.AuditLogger`) records critical mutations to `accounts_activitylog`:
- Captures: acting employee, action (`CREATE`, `UPDATE`, `DELETE`, `LOGIN`, `STATUS_CHANGE`), target module, entity name, entity ID, description, client IP address (`HTTP_X_FORWARDED_FOR` / `REMOTE_ADDR`), user agent, and timestamp.
- Automatic Payload Sanitization: passwords, tokens, and authorization headers are scrubbed (`***REDACTED***`) before database persistence.

### 6. CORS & HTTP Security Headers
- **Development:** CORS is configured to accept requests from frontend dev servers (`http://localhost:5173`, `http://localhost:3000`).
- **Production (`core.settings.production`):**
  - `CORS_ALLOW_ALL_ORIGINS = False`
  - Strict whitelist from `CORS_ALLOWED_ORIGINS`
  - `SECURE_BROWSER_XSS_FILTER = True`
  - `SECURE_CONTENT_TYPE_NOSNIFF = True`
  - `X_FRAME_OPTIONS = 'DENY'` (Clickjacking prevention)
  - `SECURE_SSL_REDIRECT = True` (Forced HTTPS)
  - `SESSION_COOKIE_SECURE = True`
  - `CSRF_COOKIE_SECURE = True`
  - `SECURE_HSTS_SECONDS = 31536000` (HTTP Strict Transport Security with preload)

---

## 4. Automated Security Test Results

The automated security test suite (`apps/accounts/test_security.py`) passed with 100% success rate:

```text
Ran 9 tests in 45.224s

OK
```

### Verified Test Cases
1. `test_unauthenticated_request_rejected`: Confirms unauthenticated access to `/api/v1/auth/me/`, `/api/v1/users/`, and `/api/v1/inventory/products/` returns `401 Unauthorized`.
2. `test_login_success_and_jwt_generation`: Confirms valid credentials return valid access/refresh tokens and emit an audit log.
3. `test_login_invalid_credentials_safely_rejected`: Confirms invalid credentials return `400 Bad Request` without information disclosure.
4. `test_expired_token_rejected`: Confirms tokens past expiration are rejected with `401 Unauthorized`.
5. `test_logout_blacklists_refresh_token`: Confirms logging out blacklists the refresh token and denies subsequent refresh requests.
6. `test_sales_staff_cannot_modify_inventory`: Confirms Sales Staff can read product catalogs but receives `403 Forbidden` on POST/PUT attempts to modify stock.
7. `test_production_staff_cannot_create_financial_expenses`: Confirms Production Staff receives `403 Forbidden` when attempting to post financial expense vouchers.
8. `test_user_cannot_access_unauthorized_resources_by_id`: Confirms IDOR attempts to view or edit another employee's profile are blocked.
9. `test_non_admin_cannot_manage_users`: Confirms non-administrative staff cannot access user creation or role provisioning endpoints.

