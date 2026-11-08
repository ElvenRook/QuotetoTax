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
  # MSYS rewrites bare Windows flags (/Delete /TN /F) into file paths when Git
  # Bash launches a native exe — which made this loop silently do nothing.
  # MSYS2_ARG_CONV_EXCL='*' turns that rewriting off for these calls.
  for t in QTT-Ops-Watchdog QTT-Ops-BackupVerifier QTT-Ops-SecuritySentinel QTT-Ops-MaintenanceSteward; do
    MSYS2_ARG_CONV_EXCL='*' schtasks /Delete /TN "$t" /F >/dev/null 2>&1 || true
  done

  # Verify — never report success while a task survives (the flash would too).
  csv="$(MSYS2_ARG_CONV_EXCL='*' schtasks /Query /FO CSV 2>/dev/null)"
  rc=$?
  if [ "$rc" -ne 0 ]; then
    echo "ERROR: could not query scheduled tasks (schtasks rc=$rc); deletion is UNVERIFIED." >&2
    echo "Check from PowerShell: schtasks /Query /TN QTT-Ops-Watchdog" >&2
    exit 1
  fi
  survivors="$(printf '%s\n' "$csv" | grep -c 'QTT-Ops-' || true)"
  if [ "${survivors:-0}" -gt 0 ] 2>/dev/null; then
    echo "ERROR: $survivors QTT-Ops-* task(s) still scheduled - windows will keep flashing." >&2
    echo "Remove them: powershell -File ops/timers/uninstall-timers.ps1" >&2
    exit 1
  fi
fi

echo "STOPPED marker set; scheduled tasks removed (verified)."
echo "Agents will not run until ops/bin/enable-agents.sh is executed."
