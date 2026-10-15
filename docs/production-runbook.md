# Production Runbook

Operational procedures for running QuotetoTax in production. Development is
local-first; this runbook covers the hosting recommendation (VPS + Docker
Compose + Caddy — not yet commissioned), backups, restore, and incident
basics. Companion docs: `SECURITY.md` (controls), `docs/gdpr.md` (retention),
`docs/playbook/` (DDoS, alerting).

---

## 1. Hosting posture (recommended, not commissioned)

Single VPS + Docker Compose + Caddy. No managed PaaS — keeps the GDPR data
boundary simple (one jurisdiction, one host, one database) and matches the
Cyber Essentials self-assessment scope.

| Layer | Choice | Notes |
|---|---|---|
| Edge / TLS | Caddy | Automatic Let's Encrypt; reverse-proxies to the app |
| App | Next.js (node) container | `next build` → `next start`; one replica v1 |
| Database | PostgreSQL 17 container | Named volume; never expose publicly |
| Backups | `pg_dump -Fc` + attachment zip | Off-host copy (see §2) |

**Environment:** set `APP_URL` to the canonical public origin, a strong
`BETTER_AUTH_SECRET` (≥32 chars), `DATABASE_URL` (+ `DATABASE_URL_DIRECT`),
`EMAIL_*` for password reset, and optionally Turnstile / Sentry. Never commit
`.env`; inject via Compose env or an env-file outside the repo.

**Before first deploy:** `npm run db:migrate` (or `db:deploy` in CI), seed an
owner account, confirm `/api/health` returns `{"status":"ok","db":"up"}`.

---

## 2. Backups

Two artefacts, both produced by existing scripts:

| What | Command | Artifact |
|---|---|---|
| Database | `npm run db:backup` | `backups/backup-<stamp>/qtt_dev.dump` (`pg_dump -Fc`) |
| Attachments | (runs inside `db:backup`) | `backups/files-<stamp>.zip` |

Both keep the 14 most recent. **Schedule them** (cron/systemd timer on the
host) and **copy the result off-host** (object storage or another machine in
the same jurisdiction). A backup that only lives on the production VPS is not
a backup.

```sh
# Nightly example (host crontab), then rsync off-host:
15 2 * * * cd /opt/quotetotax && npm run db:backup && rsync -a backups/ backup-host:/qtt-backups/
```

**Non-negotiable:** never run a destructive DB operation (reset, purge,
rollback) without a fresh backup first.

---

## 3. Restore

| Goal | Command |
|---|---|
| Restore newest (or given) dump into the live DB | `npm run db:restore [dump-or-dir]` |
| Restore attachments | `npm run files:restore` |
| **Prove a backup is restorable** (safe, throwaway DB) | `npm run restore:drill [dump-or-dir]` |

`db:restore` **drops the public schema** — stop the app first (active
connections block the drop). `files:restore` moves the current attachments
aside (`*.pre-restore-<stamp>`), never deletes.

**Drill on a schedule.** A backup you have never restored is a hypothesis.
`restore:drill` restores into a throwaway `qtt_restore_drill` database,
verifies the core tables are present and queryable, then drops it — safe to
run while production is up. Aim for **monthly**, and always after changing the
backup method.

---

## 4. Incident basics

1. **Assess:** `/api/health` (app + DB), host metrics, recent deploys.
2. **Contain:** take the app down (`docker compose stop app`) rather than
   leave a compromised or corrupt instance serving.
3. **Preserve:** snapshot the DB volume and logs before cleanup.
4. **Restore:** `db:restore` + `files:restore` from the newest **known-good**
   off-host backup (verify with `restore:drill` first if unsure).
5. **Rotate:** if secret exposure is possible — `BETTER_AUTH_SECRET` (signs all
   sessions; see AGENTS.md rotation note for OAuth ciphertext impact), DB
   credentials, email/API keys.
6. **Review:** what failed, update this runbook and `SECURITY.md`.

DDoS specifics: `docs/playbook/ddos.md`. Alerting: `docs/playbook/alerting.md`.

---

## 5. Routine hygiene

| Cadence | Task |
|---|---|
| Daily | Automated `db:backup` ran; off-host copy succeeded |
| Weekly | `npm run db:purge-retired` (dry-run first) — GDPR retention |
| Monthly | `npm run restore:drill`; review `npm run audit` / `npm run security:sigs` |
| Quarterly | Dependency + base-image updates; restore-drill from the off-host copy |
| On change | Re-run the local gates: `lint · typecheck · test · build` (CI runs these on push) |
