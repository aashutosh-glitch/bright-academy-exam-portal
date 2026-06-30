#!/usr/bin/env sh
set -eu

BACKUP_DIR="${BACKUP_DIR:-./deploy/backups}"
DATABASE_URL="${DATABASE_URL:?DATABASE_URL is required}"
PG_DATABASE_URL="$(printf '%s' "$DATABASE_URL" | sed -E 's/[?&]schema=[^&]*//; s/\?&/?/; s/[?&]$//')"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="$BACKUP_DIR/bright_exam_$STAMP.dump"
SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
LOCAL_PG_DUMP="$SCRIPT_DIR/../.infra/db-runtime/bin/pg_dump"
PG_DUMP_BIN="${PG_DUMP_BIN:-pg_dump}"

if [ -x "$LOCAL_PG_DUMP" ]; then
  PG_DUMP_BIN="${PG_DUMP_BIN:-$LOCAL_PG_DUMP}"
fi

if ! command -v "$PG_DUMP_BIN" >/dev/null 2>&1; then
  if [ -x "$LOCAL_PG_DUMP" ]; then
    PG_DUMP_BIN="$LOCAL_PG_DUMP"
  else
    echo "pg_dump was not found. Install PostgreSQL client tools or set PG_DUMP_BIN." >&2
    exit 1
  fi
fi

mkdir -p "$BACKUP_DIR"
"$PG_DUMP_BIN" "$PG_DATABASE_URL" --format=custom --no-owner --no-acl --file="$FILE"
find "$BACKUP_DIR" -name 'bright_exam_*.dump' -type f -mtime +"$KEEP_DAYS" -delete

echo "$FILE"
