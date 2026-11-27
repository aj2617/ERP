#!/usr/bin/env bash
# ==============================================================================
# Smart Manufacturing ERP - Database Backup & Disaster Recovery Script
# ==============================================================================
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
CONTAINER_NAME="${DB_CONTAINER:-erp_postgres_db}"
DB_NAME="${DB_NAME:-erp_manufacturing}"
DB_USER="${DB_USER:-postgres}"

mkdir -p "${BACKUP_DIR}"

usage() {
    echo "Usage: $0 [backup|restore <file>]"
    echo "  backup          Takes a compressed SQL dump of the ERP database."
    echo "  restore <file>  Restores the database from the specified backup file."
    exit 1
}

backup() {
    local backup_file="${BACKUP_DIR}/erp_backup_${TIMESTAMP}.sql.gz"
    echo "==> [$(date)] Initiating backup for '${DB_NAME}' from container '${CONTAINER_NAME}'..."
    
    docker exec -t "${CONTAINER_NAME}" pg_dump -U "${DB_USER}" -d "${DB_NAME}" --clean --if-exists | gzip > "${backup_file}"
    
    local size
    size=$(du -h "${backup_file}" | cut -f1)
    echo "==> [SUCCESS] Database backup saved to: ${backup_file} (${size})"
}

restore() {
    local target_file="${1:-}"
    if [[ -z "${target_file}" || ! -f "${target_file}" ]]; then
        echo "Error: Backup file '${target_file}' not found."
        exit 1
    fi

    echo "==> [WARNING] You are about to overwrite '${DB_NAME}' with '${target_file}'!"
    read -p "Are you sure you want to proceed? (yes/no): " confirm
    if [[ "${confirm}" != "yes" ]]; then
        echo "Restore cancelled."
        exit 0
    fi

    echo "==> Restoring database from ${target_file}..."
    gunzip -c "${target_file}" | docker exec -i "${CONTAINER_NAME}" psql -U "${DB_USER}" -d "${DB_NAME}"
    echo "==> [SUCCESS] Database restored successfully."
}

case "${1:-}" in
    backup)
        backup
        ;;
    restore)
        restore "${2:-}"
        ;;
    *)
        usage
        ;;
esac

