#!/usr/bin/env bash
# KILL SWITCH — stops every ops agent immediately.
# 1) touches ops/logs/STOPPED (run-agent.sh exits silently while this exists)
# 2) deletes all QTT-Ops-* Windows scheduled tasks (no-op on Linux)
# Re-enable with ops/bin/enable-agents.sh
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
mkdir -p "$ROOT/ops/logs"
touch "$ROOT/ops/logs/STOPPED"

if command -v schtasks >/dev/null 2>&1; then
  for t in QTT-Ops-Watchdog QTT-Ops-BackupVerifier QTT-Ops-SecuritySentinel QTT-Ops-MaintenanceSteward; do
    schtasks /Delete /TN "$t" /F >/dev/null 2>&1 || true
  done
fi

echo "STOPPED marker set; scheduled tasks removed (if any)."
echo "Agents will not run until ops/bin/enable-agents.sh is executed."
