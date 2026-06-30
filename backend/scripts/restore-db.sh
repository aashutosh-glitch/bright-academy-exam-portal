#!/usr/bin/env sh
set -eu

DATABASE_URL="${DATABASE_URL:?DATABASE_URL is required}"
PG_DATABASE_URL="$(printf '%s' "$DATABASE_URL" | sed -E 's/[?&]schema=[^&]*//; s/\?&/?/; s/[?&]$//')"
BACKUP_FILE="${1:?Usage: scripts/restore-db.sh path/to/backup.dump}"
SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
LOCAL_PG_RESTORE="$SCRIPT_DIR/../.infra/db-runtime/bin/pg_restore"
PG_RESTORE_BIN="${PG_RESTORE_BIN:-pg_restore}"

if [ ! -f "$BACKUP_FILE" ]; then
  echo "Backup file not found: $BACKUP_FILE" >&2
  exit 1
fi

if [ -x "$LOCAL_PG_RESTORE" ]; then
  PG_RESTORE_BIN="${PG_RESTORE_BIN:-$LOCAL_PG_RESTORE}"
fi

if ! command -v "$PG_RESTORE_BIN" >/dev/null 2>&1; then
  if [ -x "$LOCAL_PG_RESTORE" ]; then
    PG_RESTORE_BIN="$LOCAL_PG_RESTORE"
  else
    echo "pg_restore was not found. Install PostgreSQL client tools or set PG_RESTORE_BIN." >&2
    exit 1
  fi
fi

"$PG_RESTORE_BIN" "$BACKUP_FILE" \
  --dbname="$PG_DATABASE_URL" \
  --clean \
  --if-exists \
  --no-owner \
  --no-acl \
  --single-transaction \
  --exit-on-error
