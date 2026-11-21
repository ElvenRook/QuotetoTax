# Restore drill: proves a pg_dump archive is actually restorable, without
# touching the real database. Restores the dump into a throwaway database
# (qtt_restore_drill), sanity-checks key tables have rows, then drops it.
#
# Usage: npm run restore:drill [path-to-dump | path-to-backup-dir]
#        (no argument = newest backups/backup-*/qtt_dev.dump)
#
# Safe to run while the dev server is up - it never touches DATABASE_URL's
# database, only the drill database derived from it. Exit code 0 = drill passed.
#
# Every run appends a row to backups/DRILL-LOG.md (machine-local evidence that
# a backup was restored, not merely taken). Copy completed rows into the
# "Drill record" table in docs/disaster-recovery.md §6.
#
# DESTRUCTIVE SCOPE: issues DROP DATABASE on the throwaway qtt_restore_drill
# only. Per AGENTS.md this needs explicit human consent to run.

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$backupRoot = Join-Path $root "backups"
$drillDb = "qtt_restore_drill"

# Appends one row to backups/DRILL-LOG.md. Machine-local by design (backups/
# is gitignored) - the committed evidence lives in docs/disaster-recovery.md §6.
function Write-DrillRecord([string]$Result, [string]$Detail) {
    if (-not (Test-Path -LiteralPath $backupRoot)) {
        New-Item -ItemType Directory -Path $backupRoot -Force | Out-Null
    }
    $log = Join-Path $backupRoot "DRILL-LOG.md"

    $hash = "-"
    if (Test-Path -LiteralPath $dump) {
        try {
            $hash = (Get-FileHash -LiteralPath $dump -Algorithm SHA256).Hash.ToLowerInvariant().Substring(0, 16)
        } catch { }
    }
    $rel = $dump
    if ($dump.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)) {
        $rel = $dump.Substring($root.Length).TrimStart('\', '/')
    }
    $utc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss") + "Z"

    if (-not (Test-Path -LiteralPath $log)) {
        $header = @(
            "# Restore drill log",
            "",
            "Evidence that a backup was actually restored, not just taken.",
            "`backups/` is gitignored, so this file is machine-local by design.",
            "Copy completed rows into the `Drill record` table in",
            "`docs/disaster-recovery.md` §6 as the committed evidence.",
            "",
            "| UTC | Dump | SHA-256 (first 16) | Result | Detail |",
            "|-----|------|--------------------|--------|--------|"
        )
        Set-Content -LiteralPath $log -Value ($header -join "`n") -Encoding utf8
    }
    $row = "| {0} | `{1}` | `{2}` | **{3}** | {4} |" -f $utc, $rel, $hash, $Result, $Detail
    Add-Content -LiteralPath $log -Value $row -Encoding utf8
    Write-Host "Drill record appended to: $log"
}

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

# Verify integrity first - a drill against a corrupted dump proves nothing.
Write-Host ""
& (Join-Path $PSScriptRoot "checksum.ps1") verify $dump -AllowMissing
if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "Checksum verification FAILED for $dump - drill aborted before touching any database."
    Write-DrillRecord "FAILED" "checksum verification failed - dump not restored"
    exit 1
}
Write-Host ""

# Read DATABASE_URL from .env and derive the drill URL (same host/port/user,
# different database name) so we never touch the real database.
$envFile = Join-Path $root ".env"
$dbLine = (Get-Content -LiteralPath $envFile) | Where-Object { $_ -match '^DATABASE_URL=' } | Select-Object -First 1
if (-not $dbLine) { Write-Error "DATABASE_URL not found in .env" }
$dbUrl = ($dbLine -replace '^DATABASE_URL=', '').Trim().Trim('"', "'")

$u = [System.Uri]$dbUrl
$builder = New-Object System.Text.StringBuilder
[void]$builder.Append("$($u.Scheme)://$($u.UserInfo)@$($u.Host):$($u.Port)/$drillDb")
if ($u.Query) { [void]$builder.Append($u.Query) }
$drillUrl = $builder.ToString()

Write-Host "Restore drill"
Write-Host "  Dump:           $dump"
Write-Host "  Drill database: $drillDb (derived from DATABASE_URL host; real DB untouched)"
Write-Host ""

# Drop + recreate the drill database (cannot drop while connected to it).
$adminUrl = $drillUrl -replace "/$drillDb(\?|$)", "/postgres`$1"
& $psql $adminUrl -c "DROP DATABASE IF EXISTS $drillDb WITH (FORCE);"
if ($LASTEXITCODE -ne 0) { Write-Error "Failed to drop drill database" }
& $psql $adminUrl -c "CREATE DATABASE $drillDb;"
if ($LASTEXITCODE -ne 0) { Write-Error "Failed to create drill database" }

$drillOk = $false
$drillDetail = ""
try {
    & $pgRestore -d $drillUrl --no-owner $dump
    if ($LASTEXITCODE -ne 0) { Write-Error "pg_restore failed with exit code $LASTEXITCODE" }

    # Sanity checks: the drill DB must contain the core tables and they must
    # be queryable. Row counts are reported but not required - an empty
    # Quotation/Invoice table is a legitimate state for a fresh database; a
    # missing or unreadable table means the restore is broken.
    $checks = @("User", "Business", "Quotation", "Invoice")
    $parts = @()
    foreach ($table in $checks) {
        $row = & $psql $drillUrl -t -A -c "SELECT COUNT(*) FROM ""$table"";" 2>$null
        if ($LASTEXITCODE -ne 0) { Write-Error "Table missing or unreadable after restore: $table - drill FAILED" }
        $count = 0
        [void][int]::TryParse("$row".Trim(), [ref]$count)
        $parts += "$table=$count"
        Write-Host ("  {0,-12} {1,8} rows" -f $table, $count)
    }

    Write-Host ""
    Write-Host "Restore drill PASSED - backup is restorable."
    $drillOk = $true
    $drillDetail = $parts -join ", "
}
catch {
    # Recorded rather than thrown: the evidence row matters as much as the exit code.
    $drillDetail = $_.Exception.Message
}
finally {
    & $psql $adminUrl -c "DROP DATABASE IF EXISTS $drillDb WITH (FORCE);" 2>$null
}

if ($drillOk) {
    Write-DrillRecord "PASSED" $drillDetail
    exit 0
}
Write-Host ""
Write-Host "Restore drill FAILED: $drillDetail"
Write-DrillRecord "FAILED" $drillDetail
exit 1
