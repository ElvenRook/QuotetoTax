$ErrorActionPreference = "Stop"

# Schema provider is postgresql. Never point DATABASE_URL at file:./e2e.db
# (Prisma rejects non-postgres URLs with P1012). Never --force-reset a shared DB.
#
# Local: load .env so seed hashing uses the same BETTER_AUTH_SECRET the
# playwright webServer will load via Next.js.
# CI: DATABASE_URL / BETTER_AUTH_SECRET come from the job environment.

function Import-DotEnv {
  if (-not (Test-Path ".env")) { return }
  Get-Content ".env" | ForEach-Object {
    $line = $_.Trim()
    if ($line -eq "" -or $line.StartsWith("#")) { return }
    if ($line -match '^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') {
      $key = $Matches[1]
      $val = $Matches[2].Trim()
      if ($val.Length -ge 2 -and $val.StartsWith('"') -and $val.EndsWith('"')) {
        $val = $val.Substring(1, $val.Length - 2)
      } elseif ($val.Length -ge 2 -and $val.StartsWith("'") -and $val.EndsWith("'")) {
        $val = $val.Substring(1, $val.Length - 2)
      }
      # Prefer already-set process/CI env over .env (same rule as dotenv)
      if (-not [Environment]::GetEnvironmentVariable($key)) {
        Set-Item -Path "Env:$key" -Value $val
      }
    }
  }
}

Import-DotEnv

# Prefer TEST_DATABASE_URL (points to `ci` branch) so e2e runs don't hit production.
# Falls back to DATABASE_URL if TEST_DATABASE_URL isn't set.
$env:DATABASE_URL = $env:TEST_DATABASE_URL ?? $env:DATABASE_URL

if (-not $env:DATABASE_URL) {
  throw "DATABASE_URL is not set (add it to .env or the CI job environment)."
}
if (-not $env:BETTER_AUTH_SECRET) {
  throw "BETTER_AUTH_SECRET is not set (add it to .env or the CI job environment)."
}

# Bypass Neon's pooler for DDL/seed: it leaks session search_path across
# clients, so prisma's SET search_path can land DDL in the wrong schema.
if ($env:DATABASE_URL.Contains("-pooler.")) {
  $env:DATABASE_URL = $env:DATABASE_URL.Replace("-pooler.", ".")
}

# Non-Prisma consumers (pg-boss in src/server/queue.ts) read
# DATABASE_URL_DIRECT directly — point it at the same direct URL.
$env:DATABASE_URL_DIRECT = $env:DATABASE_URL

# Force-refresh the owner password hash to the documented seed constant so
# Playwright can always sign in. NOTE: hashPassword is plain salted scrypt and
# is NOT keyed to BETTER_AUTH_SECRET (audit S-08) — the refresh guarantees the
# password matches the constant, nothing about the secret.
$env:SEED_FORCE_PASSWORD = "1"

# Push schema without --force-reset (shared DB may hold real data).
# Prisma 7: no implicit `prisma generate` anymore — generate explicitly first.
npx prisma generate
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

npx prisma db push
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

npx tsx prisma/seed.ts
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "e2e database ready (DATABASE_URL host set; seed password force-refreshed)"
