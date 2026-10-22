#!/usr/bin/env bash
# Re-enable the ops agent fleet after a kill-switch stop.
# Removes the STOPPED marker and reinstalls the Windows scheduled tasks.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
rm -f "$ROOT/ops/logs/STOPPED"

if command -v schtasks >/dev/null 2>&1; then
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$ROOT/ops/timers/install-timers.ps1"
else
  echo "schtasks not found (Linux host?) — recreate systemd timers per docs/ops/agents.md."
fi
