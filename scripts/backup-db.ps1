# Backs up the local SQLite dev database (prisma/dev.db) to backups/.
# Usage: npm run db:backup
# Keeps the 14 most recent backups. For PostgreSQL production deployments,
# use pg_dump instead (see README -> Backups).

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$db = Join-Path $root "prisma\dev.db"
$backupRoot = Join-Path $root "backups"
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$dest = Join-Path $backupRoot "backup-$stamp"

if (-not (Test-Path -LiteralPath $db)) {
    Write-Error "Database not found at $db -- is this a fresh checkout? Run npm run db:migrate first."
}

New-Item -ItemType Directory -Path $dest -Force | Out-Null

foreach ($suffix in @("", "-wal", "-shm")) {
    $src = "$db$suffix"
    if (Test-Path -LiteralPath $src) {
        Copy-Item -LiteralPath $src -Destination (Join-Path $dest "dev.db$suffix")
    }
}

$size = [math]::Round((Get-Item (Join-Path $dest "dev.db")).Length / 1MB, 2)
Write-Host "Backup created: $dest ($size MB)"

$keep = 14
$all = Get-ChildItem -LiteralPath $backupRoot -Directory | Where-Object { $_.Name -like "backup-*" } | Sort-Object Name -Descending
$pruned = $all | Select-Object -Skip $keep
foreach ($old in $pruned) {
    Remove-Item -LiteralPath $old.FullName -Recurse -Force
    Write-Host "Pruned old backup: $($old.Name)"
}
