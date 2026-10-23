#!/usr/bin/env bash
# Run one ops agent headlessly via opencode. Called by Task Scheduler / systemd.
# Usage: run-agent.sh <agent-name> "<prompt>"
# Respects the kill switch (ops/logs/STOPPED). Logs to ops/logs/<agent>-<date>.log
# and appends a line to ops/logs/audit.log. Hard-capped at 15 minutes.
set -uo pipefail

AGENT="${1:?agent name required}"
PROMPT="${2:?prompt required}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

if [ -f "$ROOT/ops/logs/STOPPED" ]; then
  exit 0
fi

mkdir -p "$ROOT/ops/logs"
LOG="$ROOT/ops/logs/${AGENT}-$(date -u +%Y-%m-%d).log"
cd "$ROOT"

# Resolve a binary GNU timeout can exec. On Git Bash, `opencode` is a .cmd
# wrapper timeout cannot run; `opencode2` is the real shim -> opencode2.exe.
OPENCODE_BIN="$(command -v opencode2 2>/dev/null || command -v opencode 2>/dev/null || true)"
if [ -z "$OPENCODE_BIN" ]; then
  "$ROOT/ops/bin/audit-log.sh" "$AGENT" "rc=127" "opencode CLI not found"
  exit 127
fi

# The agents run on the local Ollama model (ollama/gpt-oss:20b — same model
# as local Strix pentests, /v1 endpoint, no API key) — nothing from the app
# .env is exported here. Agents must never see DATABASE_URL or other app secrets.

echo "=== $(date -u +%Y-%m-%dT%H:%M:%SZ) run start ===" >> "$LOG"
timeout 900 "$OPENCODE_BIN" run --agent "$AGENT" --auto --standalone \
  --model "ollama/gpt-oss:20b" "$PROMPT" >> "$LOG" 2>&1
rc=$?
echo "=== $(date -u +%Y-%m-%dT%H:%M:%SZ) run end rc=$rc ===" >> "$LOG"

"$ROOT/ops/bin/audit-log.sh" "$AGENT" "rc=$rc" ""
exit "$rc"
