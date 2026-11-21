# Restores a pg_dump archive produced by scripts/backup-pg.ps1 into the local
# PostgreSQL database (DATABASE_URL from .env).
# Usage: npm run db:restore [path-to-dump | path-to-backup-dir]
#        (no argument = newest backups/backup-*/qtt_dev.dump)
#
# WARNING: destructive - the current public schema is dropped first.
# Stop the dev server before restoring (active connections block the drop).
#
# The archive's SHA-256 sidecar (if present) is verified BEFORE anything is
# dropped, so a corrupted or truncated dump can never reach the restore step.

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$backupRoot = Join-Path $root "backups"

# Resolve pg_restore / psql like backup-pg.ps1 resolves pg_dump.
function Resolve-PgTool([string]$name) {
    if (Get-Command $name -ErrorAction SilentlyContinue) { return $name }
    $candidate = "C:\Program Files\PostgreSQL\17\bin\$name.exe"
    if (Test-Path $candidate) { return $candidate }
    Write-Error "$name not found - install PostgreSQL 17 or add its bin directory to PATH."
}
$pgRestore = Resolve-PgTool "pg_restore"
$psql = Resolve-PgTool "psql"

# Resolve the dump file from the argument (file or directory) or pick the newest.
if ($args.Count -gt 0) {
    $target = Resolve-Path -LiteralPath $args[0]
    if (Test-Path -LiteralPath $target -PathType Container) {
        $dump = Join-Path $target "qtt_dev.dump"
    } else {
        $dump = $target.Path
    }
} else {
    $latest = Get-ChildItem -LiteralPath $backupRoot -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -like "backup-*" } | Sort-Object Name -Descending | Select-Object -First 1
    if (-not $latest) { Write-Error "No backups found in $backupRoot - run 'npm run db:backup' first." }
    $dump = Join-Path $latest.FullName "qtt_dev.dump"
}
if (-not (Test-Path -LiteralPath $dump)) { Write-Error "Dump file not found: $dump" }

# Verify integrity BEFORE the destructive step. Missing sidecar = warn and
# continue (backups predate checksum support); mismatch = abort.
Write-Host ""
& (Join-Path $PSScriptRoot "checksum.ps1") verify $dump -AllowMissing
if ($LASTEXITCODE -ne 0) { Write-Error "Checksum verification FAILED for $dump - aborting restore." }
Write-Host ""

# Read DATABASE_URL from .env (strip optional surrounding quotes).
$envFile = Join-Path $root ".env"
$dbLine = (Get-Content -LiteralPath $envFile) | Where-Object { $_ -match '^DATABASE_URL=' } | Select-Object -First 1
if (-not $dbLine) { Write-Error "DATABASE_URL not found in .env" }
$dbUrl = ($dbLine -replace '^DATABASE_URL=', '').Trim().Trim('"', "'")

Write-Host "Restoring $dump"
Write-Host "WARNING: drops the public schema of the database in DATABASE_URL."
Write-Host ""

# Drop + recreate the public schema (pg_restore --clean is not reliable when
# object dependencies changed between versions), then restore everything.
& $psql $dbUrl -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
if ($LASTEXITCODE -ne 0) { Write-Error "Failed to reset schema" }

& $pgRestore -d $dbUrl --no-owner $dump
if ($LASTEXITCODE -ne 0) { Write-Error "pg_restore failed with exit code $LASTEXITCODE" }

Write-Host ""
Write-Host "Restore complete from: $dump"
