#!/usr/bin/env bash
# Send a message to the ops Telegram chat.
# Usage: notify-telegram.sh "message text" [info|warn|p1|p2]
# Reads TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID from ops/.env. Exit 0 on success.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
set -a
# shellcheck disable=SC1091
source "$ROOT/ops/.env"
set +a

: "${TELEGRAM_BOT_TOKEN:?TELEGRAM_BOT_TOKEN missing from ops/.env}"
: "${TELEGRAM_CHAT_ID:?TELEGRAM_CHAT_ID missing from ops/.env}"

TEXT="${1:?message text required}"
SEV="${2:-info}"
case "$SEV" in
  p1) PREFIX="[P1]" ;;
  p2) PREFIX="[P2]" ;;
  warn) PREFIX="[WARN]" ;;
  *)  PREFIX="[INFO]" ;;
esac

# Exact-duplicate guard: skip re-sending the identical message within 10 min.
LOG="$ROOT/ops/logs/telegram-sent.log"
HASH="$(printf '%s' "${PREFIX} ${TEXT}" | md5sum | cut -d' ' -f1)"
NOW="$(date +%s)"
if [ -f "$LOG" ]; then
  LAST="$(tail -1 "$LOG" 2>/dev/null || true)"
  if [ "${LAST%% *}" = "$HASH" ] && [ $(( NOW - ${LAST##* } )) -lt 600 ]; then
    echo "SENT telegram ${SEV} skipped-duplicate"
    exit 0
  fi
fi

RESP="$(curl -sS --retry 2 --max-time 15 \
  -X POST "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage" \
  --data-urlencode "chat_id=${TELEGRAM_CHAT_ID}" \
  --data-urlencode "text=${PREFIX} ${TEXT}" \
  --data-urlencode "disable_web_page_preview=true")"
printf '%s' "$RESP" | grep -q '"ok":true'
printf '%s %s\n' "$HASH" "$NOW" >> "$LOG"
echo "SENT telegram ${SEV} ok"
