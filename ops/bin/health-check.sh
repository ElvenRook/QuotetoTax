#!/usr/bin/env bash
# Probe app health endpoints. Usage: health-check.sh [base_url]
# Prints one line: shallow=<ok|down|error> deep=<ok|degraded|down|error>
# Exit codes: 0 = both ok, 1 = deep degraded (DB down), 2 = app down.
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
ARG_URL="${1:-}"
set -a
# shellcheck disable=SC1091
source "$ROOT/ops/.env"
set +a

# Explicit argument beats ops/.env (which this script just sourced).
BASE="${ARG_URL:-${OPS_APP_URL:-http://localhost:3000}}"
TIMEOUT=10

probe() {
  local url="$1" body
  body="$(curl -sS --max-time "$TIMEOUT" --retry 1 "$url" 2>/dev/null)" || { echo "error"; return; }
  if printf '%s' "$body" | grep -q '"status":"ok"'; then echo "ok"
  elif printf '%s' "$body" | grep -q '"db":"down"'; then echo "degraded"
  else echo "down"
  fi
}

shallow="$(probe "$BASE/api/health")"
deep="$(probe "$BASE/api/v1/health")"
echo "shallow=$shallow deep=$deep"

case "$shallow:$deep" in
  ok:ok) exit 0 ;;
  ok:degraded|degraded:*) exit 1 ;;
  *) exit 2 ;;
esac
