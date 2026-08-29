# Restores a SQLite dev database from a backup.
# Usage: npm run db:restore -- backup-YYYYMMDD-HHMMSS
# Or:    npm run db:restore           (lists available backups)

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$db = Join-Path $root "prisma\dev.db"
$backupRoot = Join-Path $root "backups"

# List available backups if no argument
if ($args.Count -eq 0) {
    $all = Get-ChildItem -LiteralPath $backupRoot -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -like "backup-*" } |
        Sort-Object Name -Descending

    if ($all.Count -eq 0) {
        Write-Host "No backups found in $backupRoot"
        exit 0
    }

    Write-Host "Available backups (newest first):"
    foreach ($b in $all) {
        $backupDb = Join-Path $b.FullName "dev.db"
        $size = if (Test-Path -LiteralPath $backupDb) {
            [math]::Round((Get-Item -LiteralPath $backupDb).Length / 1MB, 2)
        } else { "?" }
        Write-Host "  $($b.Name)  ($size MB)"
    }
    Write-Host ""
    Write-Host "Usage: npm run db:restore -- backup-YYYYMMDD-HHMMSS"
    exit 0
}

$targetName = $args[0]
$backupDir = Join-Path $backupRoot $targetName

if (-not (Test-Path -LiteralPath $backupDir)) {
    Write-Error "Backup not found: $backupDir"
    exit 1
}

$backupDb = Join-Path $backupDir "dev.db"
if (-not (Test-Path -LiteralPath $backupDb)) {
    Write-Error "dev.db not found in backup: $backupDir"
    exit 1
}

# Create a safety backup of the current database before restoring
if (Test-Path -LiteralPath $db) {
    $preRestoreStamp = Get-Date -Format "yyyyMMdd-HHmmss"
    $preRestoreDir = Join-Path $backupRoot "pre-restore-$preRestoreStamp"
    New-Item -ItemType Directory -Path $preRestoreDir -Force | Out-Null
    foreach ($suffix in @("", "-wal", "-shm")) {
        $src = "$db$suffix"
        if (Test-Path -LiteralPath $src) {
            Copy-Item -LiteralPath $src -Destination (Join-Path $preRestoreDir "dev.db$suffix")
        }
    }
    Write-Host "Pre-restore backup saved: $preRestoreDir"
}

# Stop any running dev server processes (they lock the database)
$nodeProcs = Get-Process -Name "node" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -match "next dev|quotation-master" }
if ($nodeProcs) {
    Write-Host "Stopping dev server processes..."
    $nodeProcs | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
}

# Restore the database files
foreach ($suffix in @("", "-wal", "-shm")) {
    $src = Join-Path $backupDir "dev.db$suffix"
    $dst = "$db$suffix"
    if (Test-Path -LiteralPath $src) {
        Copy-Item -LiteralPath $src -Destination $dst -Force
        Write-Host "Restored: dev.db$suffix"
    } elseif (Test-Path -LiteralPath $dst) {
        Remove-Item -LiteralPath $dst -Force -ErrorAction SilentlyContinue
    }
}

$size = if (Test-Path -LiteralPath $db) {
    [math]::Round((Get-Item -LiteralPath $db).Length / 1MB, 2)
} else { "?" }
Write-Host ""
Write-Host "Database restored from $targetName ($size MB)"
Write-Host "Run 'npm run dev' to start the server."
