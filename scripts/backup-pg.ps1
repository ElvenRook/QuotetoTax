# Backs up the local PostgreSQL database (DATABASE_URL from .env) to backups/
# as a pg_dump custom-format archive, plus the attachment files.
# Usage: npm run db:backup
# Restore: npm run db:restore [path-to-dump] (defaults to the newest backup)
#
# Integrity: every dump gets a SHA-256 sidecar (<dump>.sha256) that restore
# verifies before touching the database (scripts/checksum.ps1).
# Encryption at rest is NOT enabled on this path yet — see docs/disaster-recovery.md
# §Encryption for the open item. Linux counterpart: scripts/backup-pg.sh.

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$backupRoot = Join-Path $root "backups"
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$dest = Join-Path $backupRoot "backup-$stamp"

# Resolve pg_dump: PATH first, then the default EDB/winget install location.
$pgTool = "pg_dump"
if (-not (Get-Command $pgTool -ErrorAction SilentlyContinue)) {
    $candidate = "C:\Program Files\PostgreSQL\17\bin\pg_dump.exe"
    if (Test-Path $candidate) { $pgTool = $candidate }
    else { Write-Error "pg_dump not found - install PostgreSQL 17 or add its bin directory to PATH." }
}

# Read DATABASE_URL from .env (strip optional surrounding quotes).
$envFile = Join-Path $root ".env"
$dbLine = (Get-Content -LiteralPath $envFile) | Where-Object { $_ -match '^DATABASE_URL=' } | Select-Object -First 1
if (-not $dbLine) { Write-Error "DATABASE_URL not found in .env" }
$dbUrl = ($dbLine -replace '^DATABASE_URL=', '').Trim().Trim('"', "'")

New-Item -ItemType Directory -Path $dest -Force | Out-Null
$dll = Join-Path $dest "qtt_dev.dump"

& $pgTool $dbUrl -Fc -f $dll
if ($LASTEXITCODE -ne 0) { Write-Error "pg_dump failed with exit code $LASTEXITCODE" }

# SHA-256 sidecar - covers the artefact as stored. restore-pg.ps1 /
# restore-drill.ps1 verify it BEFORE any destructive step.
& (Join-Path $PSScriptRoot "checksum.ps1") write $dll
if ($LASTEXITCODE -ne 0) { Write-Error "Failed to write checksum for $dll" }

$size = [math]::Round((Get-Item -LiteralPath $dll).Length / 1MB, 2)
Write-Host "Backup created: $dest (qtt_dev.dump, $size MB)"

$keep = 14
$all = Get-ChildItem -LiteralPath $backupRoot -Directory | Where-Object { $_.Name -like "backup-*" } | Sort-Object Name -Descending
$pruned = $all | Select-Object -Skip $keep
foreach ($old in $pruned) {
    Remove-Item -LiteralPath $old.FullName -Recurse -Force
    Write-Host "Pruned old backup: $($old.Name)"
}

# Also back up attachment files (STORAGE_DIR). Non-fatal on failure so the
# database dump above still counts as a successful run.
Write-Host ""
try {
    & (Join-Path $PSScriptRoot "backup-files.ps1")
    if ($LASTEXITCODE -ne 0) {
        Write-Warning "DB backup succeeded, but the attachment file backup FAILED - run 'npm run files:backup' to retry."
    }
} catch {
    Write-Warning "DB backup succeeded, but the attachment file backup FAILED ($($_.Exception.Message)) - run 'npm run files:backup' to retry."
}
