$ErrorActionPreference = "Stop"

# Rebuild the disposable e2e database (prisma/e2e.db) from the seed.
# NEVER run this against the dev database — it wipes whatever DATABASE_URL points at.
$env:DATABASE_URL = "file:./e2e.db"

Remove-Item -Force -ErrorAction SilentlyContinue "prisma/e2e.db", "prisma/e2e.db-journal", "prisma/e2e.db-shm", "prisma/e2e.db-wal"

npx prisma db push --force-reset
npx tsx prisma/seed.ts

Write-Host "e2e database ready: prisma/e2e.db"