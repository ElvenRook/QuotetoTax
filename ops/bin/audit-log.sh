#!/usr/bin/env bash
# Append one audit line for agent runs. Usage: audit-log.sh <agent> <result> [note]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
mkdir -p "$ROOT/ops/logs"
printf '%s %s %s %s\n' \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  "${1:?agent required}" \
  "${2:?result required}" \
  "${3:-}" >> "$ROOT/ops/logs/audit.log"
echo "AUDIT ok"
