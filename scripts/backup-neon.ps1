# Creates a Neon snapshot (point-in-time backup) of the production branch.
# Usage: npm run db:backup
# Requires: neon CLI authenticated (neon auth login)
#
# Snapshots are stored on Neon's infrastructure — no local disk needed.
# Free tier supports snapshots; retention is set to 7 days by default.

$ErrorActionPreference = "Stop"

$branch = "production"
$retentionDays = 7
$retentionSeconds = $retentionDays * 24 * 60 * 60
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$name = "backup-$stamp"

Write-Host "Creating snapshot '$name' of branch '$branch'..."

$result = neon snapshots create --branch $branch --name $name --expires-at (Get-Date).AddDays($retentionDays).ToString("yyyy-MM-ddTHH:mm:ssZ") 2>&1

if ($LASTEXITCODE -ne 0) {
    Write-Error "Snapshot creation failed: $result"
    exit 1
}

Write-Host ""
Write-Host "Snapshot created successfully."
Write-Host $result
Write-Host ""
Write-Host "To list all snapshots: neon snapshots list"
Write-Host "To restore: npm run db:restore <snapshot-id>"
