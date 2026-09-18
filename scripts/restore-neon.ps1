# Restores a Neon snapshot to the production branch.
# Usage: npm run db:restore [snapshot-id]
# If no snapshot-id is given, lists available snapshots and lets you pick.
#
# WARNING: This replaces the production database with the snapshot data.
# The restore is non-destructive until finalized — you can preview first.

$ErrorActionPreference = "Stop"

$snapshotId = $args[0]

if (-not $snapshotId) {
    Write-Host "Available snapshots:"
    Write-Host ""
    neon snapshots list
    Write-Host ""
    Write-Host "Usage: npm run db:restore <snapshot-id>"
    Write-Host "Run 'neon snapshots list' to see available snapshots."
    exit 0
}

Write-Host "WARNING: This will restore snapshot '$snapshotId' to the production branch."
Write-Host "The current production data will be replaced."
Write-Host ""
$confirm = Read-Host "Type 'RESTORE' to confirm"
if ($confirm -ne "RESTORE") {
    Write-Host "Aborted."
    exit 0
}

Write-Host ""
Write-Host "Restoring snapshot '$snapshotId' to production..."

# Restore to a temporary branch first (non-finalized)
$result = neon snapshots restore $snapshotId --target-branch production 2>&1

if ($LASTEXITCODE -ne 0) {
    Write-Error "Restore failed: $result"
    exit 1
}

Write-Host ""
Write-Host "Snapshot restored to a preview branch."
Write-Host $result
Write-Host ""
Write-Host "To finalize (swap restored data into production):"
Write-Host "  neon snapshots finalize production"
Write-Host ""
Write-Host "To preview first, connect to the restored branch:"
Write-Host "  neon psql <restored-branch-name>"
