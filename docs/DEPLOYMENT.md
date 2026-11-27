# Smart Manufacturing ERP — Production Deployment Guide

## 1. Overview
This document outlines the enterprise production deployment procedures for the **Smart Manufacturing ERP** system using Docker, Docker Compose, Nginx, Gunicorn, and PostgreSQL.

---

## 2. Infrastructure Architecture
The containerized architecture consists of four orchestrated services on an isolated Docker network (`erp_network`):
- **`nginx`**: Front-facing reverse proxy and static asset server (Port 80/443).
- **`frontend`**: React 18 / Vite SPA served via an optimized internal Nginx container.
- **`backend`**: Django 5 + Django REST Framework application running via multi-worker Gunicorn WSGI.
- **`db`**: PostgreSQL 15 Alpine database with persistent named volume storage.

---

## 3. Deployment Prerequisites
- Docker Engine $\ge 24.0$
- Docker Compose $\ge v2.20$
- Minimum 2 CPU cores, 4 GB RAM, 20 GB disk space
- Domain name pointed to the host server IP (for public deployments)

---

## 4. Environment Configuration
Create a production environment file from the template:
```bash
cp .env.production.example .env.production
```

Edit `.env.production` and configure the following mandatory values:
- `SECRET_KEY`: Set to a cryptographically secure 50+ character string.
- `DB_PASSWORD`: Strong, random password for the PostgreSQL `postgres` role.
- `ALLOWED_HOSTS`: Domain names or server IP (e.g. `localhost,erp.yourdomain.com`).
- `CORS_ALLOWED_ORIGINS`: Frontend origins permitted to connect.
- `SECURE_SSL_REDIRECT`: Set to `True` when SSL/TLS certificates are active.

---

## 5. Build and Launch Containers

### Step 1: Build and Launch Services
```bash
docker compose --env-file .env.production up -d --build
```

### Step 2: Verify Container Health
```bash
docker compose ps
```
All four services (`erp_nginx_proxy`, `erp_frontend`, `erp_backend`, `erp_postgres_db`) should report `healthy` or `running`.

### Step 3: Run Database Migrations (Automated on Startup)
The backend container automatically applies migrations upon initialization. To execute manually or verify:
```bash
docker compose exec backend python manage.py migrate
```

### Step 4: Seed Initial Furniture Fixtures
To populate initial furniture categories, materials, and warehouse configurations:
```bash
docker compose exec backend python manage.py loaddata apps/core/fixtures/initial_data.json
```

### Step 5: Create Production Administrator
```bash
docker compose exec -it backend python manage.py createsuperuser
```

---

## 6. Health Checks & Verification
The backend includes a dedicated health check endpoint:
```bash
curl -i http://localhost/api/v1/health/
```
Expected response:
```json
{
  "status": "healthy",
  "database": "connected",
  "timestamp": "2026-11-14T00:00:00Z",
  "version": "1.0.0"
}
```

---

## 7. Database Backup & Disaster Recovery

A standardized backup automation script is located in `scripts/backup.sh`.

### Perform Immediate Database Backup:
```bash
chmod +x scripts/backup.sh
./scripts/backup.sh backup
```
Backups are compressed with gzip and stored in `./backups/erp_backup_YYYYMMDD_HHMMSS.sql.gz`.

### Restore Database from Backup:
```bash
./scripts/backup.sh restore ./backups/erp_backup_YYYYMMDD_HHMMSS.sql.gz
```

### Automated Nightly Backups (Cron):
Add the following entry to the host system crontab (`crontab -e`):
```cron
0 2 * * * /opt/erp-manufacturing/scripts/backup.sh backup >> /var/log/erp_backup.log 2>&1
```

---

## 8. Logging and Diagnostics
Logs are piped to stdout/stderr and written to a rotating file inside the persistent logs volume (`logs_volume`):
- View real-time backend logs:
  ```bash
  docker compose logs -f backend
  ```
- View Nginx access & error logs:
  ```bash
  docker compose logs -f nginx
  ```
- Inspect persistent log files:
  ```bash
  docker compose exec backend ls -la /app/logs/
  ```

---

## 9. Rollback and Update Strategy
To apply an application update with minimal downtime:
1. Pull new code changes: `git pull origin main`
2. Rebuild and restart containers:
   ```bash
   docker compose --env-file .env.production up -d --build
   ```
3. Run any pending database migrations:
   ```bash
   docker compose exec backend python manage.py migrate --noinput
   ```
4. Verify system health via `/api/v1/health/`.

