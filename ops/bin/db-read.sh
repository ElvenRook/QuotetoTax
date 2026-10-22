#!/usr/bin/env bash
# Run one READ-ONLY SQL statement as the ops_readonly role.
# Usage: db-read.sh 'SELECT ...'
# Reads OPS_READONLY_DATABASE_URL from ops/.env (agent processes never see it).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
set -a
# shellcheck disable=SC1091
source "$ROOT/ops/.env"
set +a
: "${OPS_READONLY_DATABASE_URL:?OPS_READONLY_DATABASE_URL missing from ops/.env}"

# Resolve psql: PATH first, then the default EDB/winget install location
# (same fallback as scripts/backup-pg.ps1).
PSQL="$(command -v psql 2>/dev/null || true)"
if [ -z "$PSQL" ] && [ -x "/c/Program Files/PostgreSQL/17/bin/psql.exe" ]; then
  PSQL="/c/Program Files/PostgreSQL/17/bin/psql.exe"
fi
if [ -z "$PSQL" ]; then
  echo "ERROR: psql not found (PATH or PostgreSQL 17 default location)" >&2
  exit 127
fi

"$PSQL" "$OPS_READONLY_DATABASE_URL" -X -c "${1:?SQL required}"
