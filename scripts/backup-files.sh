#!/usr/bin/env bash
# Backs up attachment files (STORAGE_DIR) to backups/files-<stamp>.zip.
# Linux counterpart of scripts/backup-files.ps1 — same layout, same 14-backup
# retention, same SHA-256 sidecars. Needs zip on PATH. Also invoked
# automatically by backup-pg.sh.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BACKUP_ROOT="$ROOT/backups"
STAMP="$(date -u +%Y%m%d-%H%M%S)"

# Resolve STORAGE_DIR the same way src/lib/env.ts does: process env first,
# then .env.local, then .env, else <repo>/data/attachments.
dotenv() {
  local name="$1" line
  for f in "$ROOT/.env.local" "$ROOT/.env"; do
    [ -f "$f" ] || continue
    line="$(grep -E "^${name}=" "$f" | head -1 | cut -d= -f2- | tr -d '"\r')" || true
    if [ -n "$line" ]; then echo "$line"; return; fi
  done
}

storage_dir="${STORAGE_DIR:-$(dotenv STORAGE_DIR)}"
if [ -z "$storage_dir" ]; then
  storage_dir="$ROOT/data/attachments"
elif [[ "$storage_dir" != /* ]]; then
  storage_dir="$ROOT/$storage_dir"
fi

if [ ! -d "$storage_dir" ]; then
  echo "No attachment directory at $storage_dir - nothing to back up."
  exit 0
fi
if [ -z "$(find "$storage_dir" -type f -print -quit)" ]; then
  echo "Attachment directory is empty ($storage_dir) - nothing to back up."
  exit 0
fi

mkdir -p "$BACKUP_ROOT"
# zip if available; on Windows without zip, fall back to PowerShell
# Compress-Archive; otherwise tar.gz (Linux hosts).
if command -v zip >/dev/null 2>&1; then
  dest="$BACKUP_ROOT/files-$STAMP.zip"
  (cd "$storage_dir" && zip -qr "$dest" .)
elif command -v powershell.exe >/dev/null 2>&1; then
  dest="$BACKUP_ROOT/files-$STAMP.zip"
  powershell.exe -NoProfile -Command "Compress-Archive -Path '$(cygpath -w "$storage_dir")\\*' -DestinationPath '$(cygpath -w "$dest")' -Force" >/dev/null
else
  dest="$BACKUP_ROOT/files-$STAMP.tar.gz"
  (cd "$storage_dir" && tar -czf "$dest" .)
fi
# SHA-256 sidecar — the restore path refuses a mismatched archive.
digest="$(sha256sum "$dest" | awk '{print $1}' | tr 'A-F' 'a-f')"
printf '%s  %s\n' "$digest" "$(basename "$dest")" > "$dest.sha256"
echo "Checksum: $(basename "$dest").sha256"

size="$(du -m "$dest" | cut -f1)"
count="$(find "$storage_dir" -type f | wc -l)"
echo "File backup created: $dest ($size MB, $count files)"

# Prune old file backups (keep 14). Sidecars are excluded from the count and
# removed with their archive, so a zip is never left without its checksum.
ls -1t "$BACKUP_ROOT"/files-* 2>/dev/null | grep -v '\.sha256$' | tail -n +15 | while read -r old; do
  rm -f "$old" "$old.sha256"
  echo "Pruned old file backup: $(basename "$old")"
done || true

exit 0
