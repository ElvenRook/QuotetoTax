# Restores attachment files (STORAGE_DIR) from a backups/files-*.zip archive.
# Usage: npm run files:restore [files-YYYYMMDD-HHmmss.zip]
# If no archive is given, lists available file backups and lets you pick.
#
# WARNING: This replaces the attachment directory. The current directory is
# never deleted — it is moved aside to <STORAGE_DIR>.pre-restore-<stamp>.
# The archive's SHA-256 sidecar (if present) is verified BEFORE the prompt.

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$backupRoot = Join-Path $root "backups"

# Resolve STORAGE_DIR the same way src/lib/env.ts does.
function Get-DotEnvValue([string]$name) {
    foreach ($file in @(".env.local", ".env")) {
        $path = Join-Path $root $file
        if (-not (Test-Path -LiteralPath $path)) { continue }
        foreach ($line in Get-Content -LiteralPath $path) {
            if ($line -match "^\s*$name\s*=\s*(.*)$") {
                $value = $Matches[1].Trim().Trim('"').Trim("'")
                if ($value) { return $value }
            }
        }
    }
    return $null
}

$storageDir = $env:STORAGE_DIR
if (-not $storageDir) { $storageDir = Get-DotEnvValue "STORAGE_DIR" }
if (-not $storageDir) {
    $storageDir = Join-Path $root "data\attachments"
} elseif (-not [System.IO.Path]::IsPathRooted($storageDir)) {
    $storageDir = Join-Path $root $storageDir
}

$zipName = $args[0]

if (-not $zipName) {
    Write-Host "Available file backups:"
    Write-Host ""
    $all = @(Get-ChildItem -LiteralPath $backupRoot -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -like "files-*.zip" } | Sort-Object Name -Descending)
    if ($all.Count -eq 0) {
        Write-Host "  (none - run 'npm run files:backup' first)"
    } else {
        foreach ($z in $all) {
            $size = [math]::Round($z.Length / 1MB, 2)
            Write-Host ("  {0}  ({1} MB, {2})" -f $z.Name, $size, $z.LastWriteTime.ToString("yyyy-MM-dd HH:mm"))
        }
    }
    Write-Host ""
    Write-Host "Usage: npm run files:restore <files-YYYYMMDD-HHmmss.zip>"
    exit 0
}

$zip = Join-Path $backupRoot $zipName
if (-not (Test-Path -LiteralPath $zip)) {
    Write-Error "Backup not found: $zip"
    exit 1
}

# Verify integrity BEFORE the prompt - a mismatched archive is never unpacked.
Write-Host ""
& (Join-Path $PSScriptRoot "checksum.ps1") verify $zip -AllowMissing
if ($LASTEXITCODE -ne 0) { Write-Error "Checksum verification FAILED for $zip - aborting restore." }
Write-Host ""

Write-Host "WARNING: This replaces attachments in:"
Write-Host "  $storageDir"
Write-Host "with the contents of '$zipName'. The current files are moved aside, not deleted."
$confirm = Read-Host "Type 'RESTORE' to confirm"
if ($confirm -ne "RESTORE") {
    Write-Host "Aborted."
    exit 0
}

if (Test-Path -LiteralPath $storageDir) {
    $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
    $aside = "$storageDir.pre-restore-$stamp"
    Move-Item -LiteralPath $storageDir -Destination $aside
    Write-Host "Previous attachments moved to: $aside"
}

Expand-Archive -LiteralPath $zip -DestinationPath $storageDir
$restored = @(Get-ChildItem -LiteralPath $storageDir -File -Recurse -Force)
Write-Host "Restored $($restored.Count) files from $zipName to $storageDir"
