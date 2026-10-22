# Installs the four QTT-Ops-* scheduled tasks for the current user.
# Each task runs its ops/timers/run-*.cmd launcher -> Git Bash -> run-agent.sh.
# Usage: powershell -File ops/timers/install-timers.ps1
$ErrorActionPreference = "Stop"

$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$bash = "C:\Program Files\Git\bin\bash.exe"
if (-not (Test-Path $bash)) { throw "Git Bash not found at $bash" }

$tasks = @(
    @{ N = "QTT-Ops-Watchdog";           L = "run-watchdog.cmd";            SC = "MINUTE"; A = @("/MO", "30") },
    @{ N = "QTT-Ops-SecuritySentinel";   L = "run-security-sentinel.cmd";   SC = "DAILY";  A = @("/ST", "07:30") },
    @{ N = "QTT-Ops-BackupVerifier";     L = "run-backup-verifier.cmd";     SC = "DAILY";  A = @("/ST", "09:15") },
    @{ N = "QTT-Ops-MaintenanceSteward"; L = "run-maintenance-steward.cmd"; SC = "WEEKLY"; A = @("/D", "MON", "/ST", "08:00") }
)

foreach ($t in $tasks) {
    $launcher = Join-Path $PSScriptRoot $t.L
    if (-not (Test-Path $launcher)) { throw "Launcher missing: $launcher" }

    # Missing task on delete must not terminate the script
    $prev = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    schtasks /Delete /TN $t.N /F 2>$null | Out-Null
    $ErrorActionPreference = $prev

    schtasks /Create /TN $t.N /SC $t.SC @($t.A) /TR $launcher | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Failed to create $($t.N)" }
    Write-Host "Installed: $($t.N)"
}

Write-Host ""
Write-Host "All QTT-Ops tasks installed. Run 'schtasks /Query /TN QTT-Ops-Watchdog /V' to inspect."
