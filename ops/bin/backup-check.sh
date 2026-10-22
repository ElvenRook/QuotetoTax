#!/usr/bin/env bash
# Verify the newest local backup looks real. Usage: backup-check.sh [backups_dir]
# Checks: newest backup-* dir exists, dump age <= BACKUP_MAX_AGE_HOURS,
# dump size >= BACKUP_MIN_BYTES, attachment zip present.
# Exit 0 = ok, 1 = problem (reasons printed on stdout).
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
set -a
# shellcheck disable=SC1091
source "$ROOT/ops/.env"
set +a

DIR="${1:-$ROOT/backups}"
MAX_AGE_HOURS="${BACKUP_MAX_AGE_HOURS:-26}"
MIN_BYTES="${BACKUP_MIN_BYTES:-10240}"

PROBLEMS=()

newest="$(ls -1d "$DIR"/backup-* 2>/dev/null | sort | tail -1 || true)"
if [ -z "$newest" ]; then
  PROBLEMS+=("no backup-* directory found in $DIR")
else
  dump="$newest/qtt_dev.dump"
  if [ ! -f "$dump" ]; then
    PROBLEMS+=("newest backup ($newest) has no qtt_dev.dump")
  else
    mtime="$(stat -c %Y "$dump" 2>/dev/null || echo 0)"
    now="$(date +%s)"
    age_hours=$(( (now - mtime) / 3600 ))
    size="$(stat -c %s "$dump")"
    [ "$age_hours" -gt "$MAX_AGE_HOURS" ] && PROBLEMS+=("newest dump is ${age_hours}h old (max ${MAX_AGE_HOURS}h)")
    [ "$size" -lt "$MIN_BYTES" ] && PROBLEMS+=("newest dump is only ${size} bytes (min ${MIN_BYTES})")
  fi
  # Attachment zip lives next to backup dirs: files-<stamp>.zip (or .tar.gz)
  newest_zip="$(ls -1t "$DIR"/files-*.zip "$DIR"/files-*.tar.gz 2>/dev/null | head -1 || true)"
  if [ -z "$newest_zip" ]; then
    PROBLEMS+=("no files-*.zip attachment backup found in $DIR")
  else
    ztime="$(stat -c %Y "$newest_zip" 2>/dev/null || echo 0)"
    zage=$(( (now - ztime) / 3600 ))
    [ "$zage" -gt "$MAX_AGE_HOURS" ] && PROBLEMS+=("newest attachment zip is ${zage}h old (max ${MAX_AGE_HOURS}h)")
  fi
fi

if [ "${#PROBLEMS[@]}" -gt 0 ]; then
  printf 'FAIL: %s\n' "${PROBLEMS[@]}"
  exit 1
fi
echo "OK: newest backup $newest is present, recent and non-trivial"
exit 0
