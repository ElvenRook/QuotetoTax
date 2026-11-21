# Backs up attachment files (STORAGE_DIR) to backups/files-<stamp>.zip.
# Usage: npm run files:backup  (also runs automatically as part of db:backup)
# Keeps the 14 most recent file backups. Cost-free: plain zip on local disk.
# Each archive gets a SHA-256 sidecar (<zip>.sha256) that files:restore verifies
# before unpacking (scripts/checksum.ps1).
#
# Note: this backs up files on the machine where it runs (local dev, or a
# self-hosted deployment). Production attachments live in STORAGE_DIR on the
# deployment host — see docs/production-runbook.md.

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$backupRoot = Join-Path $root "backups"
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"

# Resolve STORAGE_DIR the same way src/lib/env.ts does:
# process env first, then .env.local, then .env, else <repo>/data/attachments.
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

if (-not (Test-Path -LiteralPath $storageDir)) {
    Write-Host "No attachment directory at $storageDir - nothing to back up."
    exit 0
}

$files = @(Get-ChildItem -LiteralPath $storageDir -File -Recurse -Force)
if ($files.Count -eq 0) {
    Write-Host "Attachment directory is empty ($storageDir) - nothing to back up."
    exit 0
}

New-Item -ItemType Directory -Path $backupRoot -Force | Out-Null
$dest = Join-Path $backupRoot "files-$stamp.zip"
Compress-Archive -Path (Join-Path $storageDir "*") -DestinationPath $dest -Force

# SHA-256 sidecar - the restore path refuses a mismatched archive.
& (Join-Path $PSScriptRoot "checksum.ps1") write $dest
if ($LASTEXITCODE -ne 0) { Write-Error "Failed to write checksum for $dest" }

$size = [math]::Round((Get-Item -LiteralPath $dest).Length / 1MB, 2)
Write-Host "File backup created: $dest ($size MB, $($files.Count) files)"

$keep = 14
# `-like` (not `-Filter`) so a sidecar like "files-X.zip.sha256" can never be
# mistaken for an archive by the retention pass.
$all = Get-ChildItem -LiteralPath $backupRoot -File | Where-Object { $_.Name -like "files-*.zip" } | Sort-Object Name -Descending
$pruned = $all | Select-Object -Skip $keep
foreach ($old in $pruned) {
    # Take the sidecar with its archive - a sidecar without its zip is noise,
    # and a zip without its sidecar is unverifiable.
    $sidecar = "$($old.FullName).sha256"
    if (Test-Path -LiteralPath $sidecar) { Remove-Item -LiteralPath $sidecar -Force }
    Remove-Item -LiteralPath $old.FullName -Force
    Write-Host "Pruned old file backup: $($old.Name)"
}

exit 0
