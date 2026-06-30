#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUNTIME="$ROOT_DIR/.infra/db-runtime/bin"
PGDATA="$ROOT_DIR/.infra/postgres-data"

if "$RUNTIME/redis-cli" -h 127.0.0.1 -p 6379 ping >/dev/null 2>&1; then
  "$RUNTIME/redis-cli" -h 127.0.0.1 -p 6379 shutdown
else
  echo "Redis is not running."
fi

if "$RUNTIME/pg_isready" -h 127.0.0.1 -p 5432 -U bright_exam >/dev/null 2>&1; then
  "$RUNTIME/pg_ctl" -D "$PGDATA" stop
else
  echo "PostgreSQL is not running."
fi
