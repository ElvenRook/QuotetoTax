# Removes all QTT-Ops-* scheduled tasks (does NOT touch the STOPPED marker;
# use ops/bin/disable-agents.sh for the full kill switch).
$ErrorActionPreference = "Continue"
foreach ($n in @("QTT-Ops-Watchdog", "QTT-Ops-BackupVerifier", "QTT-Ops-SecuritySentinel", "QTT-Ops-MaintenanceSteward")) {
    schtasks /Delete /TN $n /F 2>$null | Out-Null
    Write-Host "Removed (if present): $n"
}
