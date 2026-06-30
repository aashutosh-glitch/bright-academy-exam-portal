#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUNTIME="$ROOT_DIR/.infra/db-runtime/bin"
PGDATA="$ROOT_DIR/.infra/postgres-data"
REDIS_DIR="$ROOT_DIR/.infra/redis-data"
LOG_DIR="$ROOT_DIR/.infra/logs"

mkdir -p "$REDIS_DIR" "$LOG_DIR"

if ! "$RUNTIME/pg_isready" -h 127.0.0.1 -p 5432 -U bright_exam >/dev/null 2>&1; then
  "$RUNTIME/pg_ctl" -D "$PGDATA" -l "$LOG_DIR/postgres.log" -o "-k /private/tmp -p 5432" start
else
  echo "PostgreSQL is already running on 127.0.0.1:5432"
fi

if ! "$RUNTIME/redis-cli" -h 127.0.0.1 -p 6379 ping >/dev/null 2>&1; then
  "$RUNTIME/redis-server" --daemonize yes --dir "$REDIS_DIR" --port 6379 --appendonly yes --logfile "$LOG_DIR/redis.log"
else
  echo "Redis is already running on 127.0.0.1:6379"
fi

echo "Database services ready."
