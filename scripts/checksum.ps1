# SHA-256 sidecar checksums for backup artefacts (SOC 2 CC8.2 evidence).
#
# Usage:
#   pwsh -File scripts/checksum.ps1 write  <file>   # writes <file>.sha256
#   pwsh -File scripts/checksum.ps1 verify <file>   # recomputes + compares
#
# Sidecar format is sha256sum-compatible: "<lowercase-hex>  <basename>".
# Exit code 0 = ok (or skipped with -AllowMissing); 1 = mismatch / not a file.
param(
    [Parameter(Mandatory = $true, Position = 0)]
    [ValidateSet("write", "verify")]
    [string]$Mode,

    [Parameter(Mandatory = $true, Position = 1)]
    [string]$Path,

    # verify only: a missing sidecar is a warning, not a failure. Used by the
    # restore paths so backups taken before this script existed still restore.
    [switch]$AllowMissing
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
    Write-Host "ERROR: not a file: $Path"
    exit 1
}

$item = Get-Item -LiteralPath $Path
$sidecar = "$($item.FullName).sha256"
$actual = (Get-FileHash -LiteralPath $item.FullName -Algorithm SHA256).Hash.ToLowerInvariant()

switch ($Mode) {
    "write" {
        # Trailing newline keeps the file POSIX-friendly for sha256sum -c.
        Set-Content -LiteralPath $sidecar -Value "$actual  $($item.Name)" -Encoding ascii
        Write-Host "Checksum written: $($item.Name).sha256 ($actual)"
        exit 0
    }
    "verify" {
        if (-not (Test-Path -LiteralPath $sidecar -PathType Leaf)) {
            if ($AllowMissing) {
                Write-Warning "No checksum for $($item.Name) (backup predates checksum support) - verification skipped."
                exit 0
            }
            Write-Host "ERROR: missing checksum sidecar: $sidecar"
            exit 1
        }

        # Accept both "<hex>  <name>" and a bare "<hex>".
        $recorded = ((Get-Content -LiteralPath $sidecar -Raw) -split '\s+')[0].ToLowerInvariant()
        if ($recorded -ne $actual) {
            Write-Host "CHECKSUM MISMATCH for $($item.Name)"
            Write-Host "  recorded: $recorded"
            Write-Host "  actual:   $actual"
            Write-Host "  The file does not match the backup that was taken. Do not restore it."
            exit 1
        }
        Write-Host "Checksum OK: $($item.Name) ($actual)"
        exit 0
    }
}
