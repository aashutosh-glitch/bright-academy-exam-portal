#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUNTIME="$ROOT_DIR/.infra/db-runtime/bin"
PGDATA="$ROOT_DIR/.infra/postgres-data"
REDIS_DIR="$ROOT_DIR/.infra/redis-data"
LOG_DIR="$ROOT_DIR/.infra/logs"

mkdir -p "$REDIS_DIR" "$LOG_DIR"

DB_PORT="${DB_PORT:-5432}"

if ! nc -z 127.0.0.1 "$DB_PORT" >/dev/null 2>&1; then
  "$RUNTIME/pg_ctl" -D "$PGDATA" -l "$LOG_DIR/postgres.log" -o "-k /private/tmp -p $DB_PORT" start
else
  echo "PostgreSQL is already running on 127.0.0.1:$DB_PORT"
fi

if ! "$RUNTIME/redis-cli" -h 127.0.0.1 -p 6379 ping >/dev/null 2>&1; then
  "$RUNTIME/redis-server" --daemonize yes --dir "$REDIS_DIR" --port 6379 --appendonly yes --logfile "$LOG_DIR/redis.log"
else
  echo "Redis is already running on 127.0.0.1:6379"
fi

echo "Database services ready."
