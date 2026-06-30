#!/usr/bin/env sh
set -eu

URL="${HEALTHCHECK_URL:-http://127.0.0.1:4000/health}"
BODY="$(curl -fsS --max-time 5 "$URL")"

echo "$BODY" | grep '"ok":true' >/dev/null
echo "$BODY"
