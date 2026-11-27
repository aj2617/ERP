# SMART MANUFACTURING ERP - SETUP GUIDE

## Prerequisites
- Python 3.11+ (Tested on Python 3.13)
- PostgreSQL 15+ (Optional: SQLite fallback is preconfigured for local dev/testing)
- Node.js 18+ & npm (Tested on Node v24.13.0)

---

## 1. Backend Setup (Tier 2)

1. **Activate Virtual Environment**:
   ```bash
   # Windows PowerShell
   .\venv\Scripts\Activate.ps1
   ```

2. **Configure Environment Variables**:
   ```bash
   cd backend
   cp .env.example .env
   ```
   Edit `.env` to specify your PostgreSQL credentials (`DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT`). If PostgreSQL is not active, `USE_SQLITE_FALLBACK=True` will automatically engage local SQLite mode.

3. **Install Dependencies**:
   ```bash
   pip install -r requirements.txt
   ```

4. **Run Migrations**:
   ```bash
   python manage.py migrate
   ```

5. **Load Furniture Manufacturing Sample Data**:
   ```bash
   python manage.py seed_furniture_data
   ```
   *Alternatively:*
   ```bash
   python manage.py loaddata fixtures/furniture_sample_data.json
   ```

6. **Execute Automated Test Suite (50 Tests)**:
   ```bash
   python manage.py test
   ```

7. **Start Backend API Server**:
   ```bash
   python manage.py runserver
   ```
   The backend API runs at `http://127.0.0.1:8000/api/v1/`.  
   Django Admin is accessible at `http://127.0.0.1:8000/admin/`.

---

## 2. Frontend Setup (Tier 1)

1. **Navigate to the frontend folder**:
   ```bash
   cd frontend
   ```

2. **Install Dependencies**:
   ```bash
   npm install
   ```

3. **Start Frontend Development Server**:
   ```bash
   npm run dev
   ```
   The frontend runs at `http://localhost:3000` (or `http://localhost:5173`).  
   Vite's reverse proxy automatically routes `/api/*` requests to `http://127.0.0.1:8000`.

4. **Compile Production Build**:
   ```bash
   npm run build
   ```
   Production artifacts are generated in `frontend/dist/`.

---

## 3. Seeded Test Accounts

| Username | Role Group | Department | Password |
| :--- | :--- | :--- | :--- |
| `admin` | Admin | Executive Office | `AdminPass123!` |
| `manager_john` | Manager | Plant Operations | `AdminPass123!` |
| `inv_sarah` | Inventory Staff | Warehouse & Logistics | `AdminPass123!` |
| `pur_mike` | Purchase Staff | Procurement & Supply Chain | `AdminPass123!` |
| `prod_david` | Production Staff | Assembly Floor | `AdminPass123!` |
| `sales_emily` | Sales Staff | Corporate Sales | `AdminPass123!` |

> [!TIP]
> The login screen (`/login`) includes one-click quick-fill buttons for all test personas to enable rapid verification across different security contexts.
