#!/usr/bin/env bash
set -euo pipefail

: "${BACKUP_DIR:?Set BACKUP_DIR to mounted encrypted backup storage}"
: "${BACKUP_AGE_RECIPIENT:?Set BACKUP_AGE_RECIPIENT to the storage recipient key}"

mkdir -p "$BACKUP_DIR"
file="$BACKUP_DIR/optical-billing-$(date -u +%Y%m%dT%H%M%SZ).dump.age"
docker compose exec -T db pg_dump --username=optical --format=custom optical_billing | age --encrypt --recipient "$BACKUP_AGE_RECIPIENT" > "$file"
find "$BACKUP_DIR" -type f -name 'optical-billing-*.dump.age' -mtime +29 -delete
echo "Encrypted backup written: $file"
