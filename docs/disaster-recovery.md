# Disaster Recovery

What happens when data is lost, corrupted, or the host dies — and how we prove
recovery actually works (SOC 2 **CC8.2**, **CC9.2**).

- **Status:** targets proposed 2026-11-21 — **not yet ratified** (owner decision)
- **Companion:** `docs/production-runbook.md` §2 Backups · §3 Restore · §4 Incidents
- **Evidence:** `backups/DRILL-LOG.md` (auto-appended by `restore:drill`, machine-local)

---

## 1. Recovery targets

| Metric | Dev (this machine) | Production (target) | Rationale |
|---|---|---|---|
| **RTO** — time to restore service | 4 h | **4 h** | Solo operator, single app; a full `db:restore` of a <1 GB dump is minutes, the rest is diagnosis + verification |
| **RPO** — data you can afford to lose | 24 h | **24 h** (ratified 2026-11-22) — **nightly backup cron going forward** | Owner accepted the 24 h figure as the acceptable loss on 2026-11-22. The roadmap's "RPO 1 hour" was a fiction (nightly dumps can only deliver 24 h); the upgrade path is hourly `pg_dump` / WAL archiving + PITR |
| Backup retention | 14 runs | 14 runs (rolling) | Matches existing scripts |

> **Honesty note — resolved:** the roadmap's "RPO 1 hour (prod)" is gone. The
> design delivers **RPO ≤ 24 h**, now **ratified by the owner on 2026-11-22** as
> the acceptable loss figure, with the nightly cron as the operational default
> (user: "Once per day / every 24hrs to start with"). Hitting sub-24 h later
> requires hourly dumps or WAL archiving — not decided yet.

**Acceptable loss on a full outage:** everything since the newest verified
backup. Nothing is protected until a `restore:drill` has passed against it.

---

## 2. What is backed up

| Artefact | Command | Contents | Where it lives |
|---|---|---|---|
| Database | `npm run db:backup` | `pg_dump -Fc` of the whole schema + data | `backups/backup-<stamp>/qtt_dev.dump` |
| Attachments | runs inside `db:backup` | Uploaded files (site photos, etc.) | `backups/files-<stamp>.zip` |
| Integrity sidecars | automatic | SHA-256 of each artefact | `<artefact>.sha256` |

**Not backed up — and must be handled separately:**

| Artefact | Why | Where it should be |
|---|---|---|
| `.env` / `.env.local` | Holds `BETTER_AUTH_SECRET`, Stripe/SMTP/API keys. Never committed, never in a dump | Password manager (rotating it invalidates sessions + OAuth ciphertext — see AGENTS.md "Auth Gotcha") |
| `node_modules`, `.next*` | Rebuildable from the lockfile | n/a |
| Source code | GitHub is the copy (`docs/vendor-risk-register.md` #3) | GitHub |
| In-memory state (rate limiter, guard escalation ladder) | Never persisted by design | n/a — resets on restart, documented in `SECURITY.md` |

---

## 3. Backup schedule & integrity

| Property | Dev (today) | Production (target) |
|---|---|---|
| Trigger | **Manual** (`npm run db:backup`) | Nightly host cron: `15 2 * * * … db:backup` (runbook §2) |
| Off-host copy | ❌ local disk only | ✅ `BACKUP_OFFHOST_TARGET` rsync, or equivalent — **a backup that only lives on the dying host is not a backup** |
| Integrity | ✅ SHA-256 sidecar per artefact, verified before any restore | same |
| Encryption at rest | ❌ plaintext | see §5 |
| Unattended verification | ❌ | backup-verifier agent pages Telegram on a missing/stale backup (`docs/ops/agents.md`) — **paused until deploy** (runbook §6) |

Checksums are written by `scripts/checksum.ps1` / inline `sha256sum` and are
`sha256sum`-compatible (`<lowercase-hex>  <basename>`), so either side can
produce what the other verifies. `restore-pg.ps1`, `restore-files.ps1` and
`restore-drill.ps1` all verify **before** any destructive step, and abort on a
mismatch.

---

## 4. Restore procedures

Full commands live in `docs/production-runbook.md` §3. Summary:

| Goal | Command |
|---|---|
| Restore the database | `npm run db:restore [dump-or-dir]` — **drops the public schema; stop the app first** |
| Restore attachments | `npm run files:restore` — moves the current dir aside to `*.pre-restore-<stamp>`, never deletes |
| Prove a backup is restorable | `npm run restore:drill [dump-or-dir]` — throwaway `qtt_restore_drill` DB, safe while the app runs |

Order in a real incident (runbook §4): assess → contain → **preserve** (snapshot
before cleanup) → restore from the newest **known-good off-host** copy → rotate
secrets if exposure is possible → review.

---

## 5. Encryption at rest — **OPEN ITEM**

| Path | Status |
|---|---|
| `scripts/backup-pg.sh` (Linux) | ✅ supports `BACKUP_ENCRYPT_AGE_RECIPIENT` (age) — **opt-in, not enabled** |
| `scripts/backup-pg.ps1` (Windows, the path actually used today) | ❌ **no encryption** — dumps are plaintext on local disk |
| Restore auto-decrypt | ❌ **neither path** — `restore-pg.ps1` cannot read a `.age` archive yet |

**Why this is still open:** enabling age encryption on the PowerShell path
would produce archives that **no script in the repo can restore**, and the
branch cannot be tested on this machine (`age` is not installed). An
untestable, unrestorable "encrypted backup" is worse than a plaintext one, so
it was deliberately **not** added — shipping an untested failure mode into the
backup safety net is not an acceptable trade.

**To close it:** (1) install `age` and confirm it on PATH; (2) add a decrypt
step to `restore-pg.ps1` / `restore-drill.ps1` (verify the sidecar over the
ciphertext, decrypt to a temp file, restore, shred the temp file in a
`finally`); (3) add the same branch to `backup-pg.ps1`; (4) run a drill with
encryption on. Until then, treat backup media as sensitive as the database
itself and keep `BACKUP_OFFHOST_TARGET` inside the same jurisdiction
(`docs/gdpr.md`).

---

## 6. Drill procedure

A backup you have never restored is a hypothesis.

1. `npm run db:backup` (or point at an existing archive)
2. `npm run restore:drill [dump-or-dir]` — restores into throwaway
   `qtt_restore_drill`, checks `User` / `Business` / `Quotation` / `Invoice`
   are present and queryable, drops it
3. Exit 0 + `Restore drill PASSED` = pass; a row is appended to
   `backups/DRILL-LOG.md` automatically (pass **or** fail)
4. Copy the row into the **Drill record** table below as committed evidence
5. **Cadence:** monthly, and always after changing the backup method

> **Destructive scope:** the drill issues `DROP DATABASE` on
> `qtt_restore_drill` only — never on `DATABASE_URL`'s database. Per `AGENTS.md`
> it still requires explicit human consent to run.

### Drill record

| Date (UTC) | Archive | Result | Rows restored | Operator | Notes |
|---|---|---|---|---|---|
| 2026-11-21 16:34 | `backups/backup-20261121-155657/qtt_dev.dump` | ✅ **PASSED** | User=2, Business=2, Quotation=0, Invoice=0 | owner + agent (explicit consent per AGENTS.md) | SHA-256 verified pre-restore (`52fbb9b69c582954…`); restored into throwaway `qtt_restore_drill`, core tables queryable, DB dropped; exit 0. Raw row auto-appended to `backups/DRILL-LOG.md` |

**Gap closed 2026-11-21:** the first drill has now been run and passed — the
newest backup is **proven restorable**. Older backups remain unproven; the
cadence going forward is monthly (`docs/production-runbook.md` §3).

---

## 7. Roles

Single-operator: the owner is the only responder
(`SECURITY.md` incident runbook). Severity ladder, containment steps and
vendor contacts: `docs/escalation-matrix.md` + `docs/emergency-contacts.md`.

---

## 8. Open items

| # | Item | Blocked by |
|---|---|---|
| DR1 | ~~Ratify RTO/RPO~~ ✅ **resolved 2026-11-22** — owner accepted RPO **24 h** as acceptable loss (nightly backup cron / every-24h starting); roadmap's 1 h claim withdrawn | closed (decision recorded here) |
| DR2 | ~~Run the first `restore:drill`~~ ✅ **done 2026-11-21** (PASSED, §6) | closed — next drill due monthly |
| DR3 | Nightly cron + off-host copy | hosting decision (`docs/production-runbook.md` §1) |
| DR4 | Backup encryption + restore decrypt (§5) | install `age` |
| DR5 | Re-enable the backup-verifier agent | `npm run deploy:reenable` at deploy time |
