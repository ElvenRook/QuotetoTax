#!/usr/bin/env bash
# Backs up the PostgreSQL database (DATABASE_URL from .env) to
# backups/backup-<stamp>/qtt_dev.dump (pg_dump custom format), plus the
# attachment files. Linux counterpart of scripts/backup-pg.ps1 — same layout,
# same 14-backup retention, same SHA-256 sidecars. Needs pg_dump
# (postgresql-client) and zip on PATH.
#
# Optional (set in .env for commissioning week):
#   BACKUP_ENCRYPT_AGE_RECIPIENT  age recipient — encrypts the dump (NOT the
#                                 attachment zip). NOTE: restore-pg.ps1 does
#                                 not auto-decrypt yet — run `age -d` first.
#                                 Open item: docs/disaster-recovery.md §Encryption
#   BACKUP_OFFHOST_TARGET         rsync target  — copies the backup off-host
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BACKUP_ROOT="$ROOT/backups"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
DEST="$BACKUP_ROOT/backup-$STAMP"

db_url="$(grep -E '^DATABASE_URL=' "$ROOT/.env" | head -1 | cut -d= -f2- | tr -d '"\r')"
[ -n "$db_url" ] || { echo "DATABASE_URL not found in .env" >&2; exit 1; }

mkdir -p "$DEST"
dump="$DEST/qtt_dev.dump"

pg_dump "$db_url" -Fc -f "$dump"

# Optional age encryption (fails loudly if configured but age is missing)
artifact="$dump"
if [ -n "${BACKUP_ENCRYPT_AGE_RECIPIENT:-}" ]; then
  command -v age >/dev/null || { echo "BACKUP_ENCRYPT_AGE_RECIPIENT set but age not installed" >&2; exit 1; }
  age -r "$BACKUP_ENCRYPT_AGE_RECIPIENT" -o "$dump.age" "$dump"
  rm -f "$dump"
  artifact="$dump.age"
  echo "Encrypted: $artifact"
fi

# SHA-256 sidecar — written after encryption so it covers the artefact as
# stored. restore-pg.ps1 / restore-drill.ps1 verify it before touching data.
digest="$(sha256sum "$artifact" | awk '{print $1}' | tr 'A-F' 'a-f')"
printf '%s  %s\n' "$digest" "$(basename "$artifact")" > "$artifact.sha256"
echo "Checksum: $(basename "$artifact").sha256"

size="$(du -m "$artifact" | cut -f1)"
echo "Backup created: $DEST ($(basename "$artifact"), ${size} MB)"

# Prune old DB backups (keep 14)
ls -1d "$BACKUP_ROOT"/backup-* 2>/dev/null | sort -r | tail -n +15 | while read -r old; do
  rm -rf "$old"
  echo "Pruned old backup: $(basename "$old")"
done || true

# Attachments — non-fatal so the DB dump still counts as a successful run
echo
if ! bash "$ROOT/scripts/backup-files.sh"; then
  echo "WARNING: DB backup succeeded, but the attachment file backup FAILED - run scripts/backup-files.sh to retry." >&2
fi

# Optional off-host copy
if [ -n "${BACKUP_OFFHOST_TARGET:-}" ]; then
  rsync -a --delete-after "$BACKUP_ROOT/" "$BACKUP_OFFHOST_TARGET/"
  echo "Off-host copy updated: $BACKUP_OFFHOST_TARGET"
fi
