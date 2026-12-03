# SOC 2 Type II Implementation Roadmap

**Application:** QuotetoTax
**Date:** September 2026 · **Last verified against repo:** 21 November 2026 (second pass)
**Current Status:** 1 of 5 Tier-1 blockers fully resolved (#2 alerting), 4 partially progressed (#1 encryption, #3 CI/CD — deploy deferred, #4 vendor — register drafted, #5 backups — checksums + first restore drill PASSED 2026-11-21). Tier 2/3: docs for change management, log retention, escalation/contacts and log query all drafted 2026-11-21; enforcement items remain (AuditEvent retention implementation, hosting-blocked work). Owner decisions made 2026-11-22 — see "Needs an owner decision" for the closed ones.
**Estimated Remediation Timeline:** 1–2 weeks of owner decisions + hosting-blocked work; then a 3–12 month SOC 2 **observation window** before any Type II report is possible (earliest realistic mid-2027)
**Target:** SOC 2 Type II readiness for certification engagement

---

## Executive Summary

QuotetoTax has strong foundational security controls:
- RBAC with 30+ permissions across 20+ resource types
- Better Auth with mandatory TOTP MFA + FIDO2/passkeys, scrypt hashing, 2h idle / 12h absolute sessions with browser-session cookies
- Audit logging across 17+ mutation sites
- Behavioral guard with adaptive escalation
- Per-request CSP with nonce-based script-src
- Rate limiting on all sensitive endpoints

However, 5 critical operational controls were missing that would block SOC 2 certification. This roadmap provides a phased approach to remediation. **Updates:**
- **Encryption in transit (PostgreSQL SSL)** is designed but **not yet verifiable** — production hosting is not commissioned, so `sslmode=require` must be confirmed at deploy (`docs/security.md` In Transit has the 3-step verification).
- **Verification pass 2026-11-21 (second pass):** new docs landed — `docs/disaster-recovery.md`, `change-management.md`, `vendor-risk-register.md`, `log-retention-policy.md`, `escalation-matrix.md`, `emergency-contacts.md`, `log-query-runbook.md` — plus SHA-256 backup checksums wired into every backup/restore script. See the checklist for per-item evidence.

---

## Tier 1 -- Critical Blockers

### 1. Encryption at Rest

**Problem:** SQLite stores data in plaintext files. PostgreSQL depends entirely on the hosting provider. Attachments written to filesystem unencrypted. Backups are raw file copies.

**SOC 2 Controls Affected:** CC6.1, CC6.2, CC7.1

| Step | File(s) | Action | Effort | Status |
|------|---------|--------|--------|--------|
| 1. Configure PostgreSQL SSL | `prisma/schema.prisma`, `src/lib/env.ts` | Ensure DATABASE_URL includes `?sslmode=require`; add validation | 0.5 day | ✅ Complete (doc) — production target requires `sslmode=require`; **unverified until hosting exists** (3-step check in `docs/security.md`) |
| 2. Document encryption config | `docs/security.md` | Create security docs covering encryption at rest/in transit, key management, backup key rotation | 0.5 day | ✅ Complete — `docs/security.md` created |
| 3. Update .env.example | `.env.example` | Document PostgreSQL SSL requirement | 0.25 day | ✅ Complete — Updated with SSL documentation |
| 4. Encrypt backup files | `scripts/backup-pg.ps1`, `scripts/backup-files.ps1`, `scripts/backup-pg.sh`, `.env.example` | Encrypt backups before writing them; add the matching decrypt step to `restore-pg.ps1` | 0.5 day | ⏳ Pending — see `docs/disaster-recovery.md` §5 for why it was deliberately not shipped yet |
| 5. Migrate attachments to encrypted storage | `src/server/storage.ts`, `src/lib/env.ts` | Add S3-compatible object storage with SSE **or** an encrypted host volume; add `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | 1-2 days | ⏳ Pending — **open decision**: S3 SSE vs encrypted volume (blocked on hosting) |

**Verification:** Restore from encrypted backup; confirm PostgreSQL connection uses SSL; upload and retrieve test attachment from S3.

**Status (verified 2026-11-21):** Steps 1-3 ✅ (documentation). Steps 4-5 ⏳ still pending. Note: the problem statement's "SQLite" framing is stale — the app runs PostgreSQL 17 (Prisma 7); production hosting is VPS+Coolify, *recommended but not yet commissioned* (`docs/production-runbook.md` §1), so backup encryption applies to the host cron copy when commissioned. **New honest finding:** encryption at rest is now documented as *not implemented* anywhere in `docs/security.md` — the old "Managed by infrastructure provider / Neon AES-256" claims were aspirational and have been removed.

---

### 2. Out-of-Band Incident Alerting

**Problem (original, Sept 2026 — since resolved):** `docs/playbook/alerting.md` then stated: "Out-of-band alerting: Missing. No webhook/email/pager is configured anywhere today." **This is no longer true** — see the Status note below.

**SOC 2 Controls Affected:** CC7.2

| Step | File(s) | Action | Effort |
|------|---------|--------|--------|
| 1. Configure Sentry email alerts | Sentry dashboard | Alert Rules > New Issue > email; Alert Rules > Error rate > 10% over 30 min > email | 0.25 day |
| 2. Add security webhook for guard escalation | `src/server/security-guard.ts`, `src/lib/env.ts` | POST to configurable webhook URL after ban escalation fires; add `SECURITY_ALERT_WEBHOOK` env var | 0.5 day |
| 3. Add uptime monitoring | External service (UptimeRobot/Healthchecks.io) | Monitor `/api/health` every 5 min; alert on non-200 response | 0.25 day |
| 4. Document alerting config | `docs/playbook/alerting.md` | Update with actual configured channels, notification routing, on-call procedures | 0.25 day |

**Verification:** Trigger test ban and confirm webhook fires; stop app and confirm uptime alert within 5 minutes.

**Status (verified 2026-11-21): ✅ RESOLVED.** Step 1 → done (GlitchTip Project Alert → email, end-to-end verified 2026-09-23). Step 3 → done and exceeded (HetrixTools, two 1-min monitors on `/api/health` + `/api/v1/health`, verified 2026-09-23). Step 4 → done (`docs/playbook/alerting.md` documents all live channels incl. the Telegram ops bot, plus a re-test procedure). Step 2 (dedicated guard webhook) → **deliberately not built**; `SECURITY.md` §"Known gaps" documents the substitute: `guard.escalate` structured log lines + host logs + GlitchTip error emails + in-app audit UI. Out-of-band delivery is proven (alerts originate from HetrixTools'/GlitchTip's servers, so they arrive even if our own email transport is broken).

---

### 3. CI/CD Pipeline Verification

**Problem (original, Sept 2026 — since resolved):** `SECURITY.md` claimed "Dependabot + gitleaks + npm audit via GitHub Actions" but no `.github/` directory existed — a material misrepresentation at the time. **The workflows now exist and are green**; only the deploy step remains (see Status).

**SOC 2 Controls Affected:** CC8.1

| Step | File(s) | Action | Effort |
|------|---------|--------|--------|
| 1. Create CI workflow | `.github/workflows/ci.yml` | lint, typecheck, test, audit on push to main and PRs; Node.js 20+ | 0.5 day |
| 2. Create security scanning workflow | `.github/workflows/security.yml` | gitleaks secret scan + npm audit on weekly schedule and push to main | 0.5 day |
| 3. Create deployment workflow | `.github/workflows/deploy.yml` | host deploy on merge to main with health check gate | 0.5 day |
| 4. Update documentation | `SECURITY.md` | Update "Supply chain" section to accurately describe actual pipelines | 0.25 day |

**Verification:** Push test change and confirm CI workflow passes; run security scan manually and confirm green.

**Status (verified 2026-11-21): ✅ RESOLVED (3 of 4 steps; step 3 deferred).** The original problem is gone — `.github/workflows/` now holds `ci.yml` (lint · typecheck · test · build · prod audit, push/PR to main), `security.yml` (gitleaks full-history + dependency audits + **semgrep SAST job**, weekly + push/PR), plus `strix.yml` (paused) and `hmrc-watch.yml`. Step 4 done — `SECURITY.md` "Supply chain" row describes exactly what runs. Verified green on `482d95f` (2026-11-21). **Step 3 (deploy workflow) deferred:** production hosting (VPS + Coolify) is recommended but not commissioned — `docs/production-runbook.md` §1; when commissioned, Coolify deploys with its own health-gate rather than a `deploy.yml`.

---

### 4. Vendor Security Assessments

**Problem:** No documented vendor security assessments, DPAs, or risk register for third-party services that process customer data.

**SOC 2 Controls Affected:** CC9.1

| Step | File(s) | Action | Effort |
|------|---------|--------|--------|
| 1. Create vendor risk register | `docs/vendor-risk-register.md` | List all vendors; data access level; security posture; DPA status; risk rating | 0.5 day | ✅ **Done 2026-11-21** — 15 rows with data access, risk tier, MFA/DPA/assurance columns + an annual review template embedded in the same file |
| 2. Request SOC 2 reports | Vendor security contacts | Request SOC 2 Type II reports from critical vendors | 0.25 day | ⏳ Open — tracked as V1 in the register (vendor response time is external) |
| 3. Execute DPAs | Legal docs folder | Obtain and execute DPAs with vendors processing UK/EU customer data | 0.5 day | ⏳ Open — tracked as V2/V3 (kept **outside** the repo) |
| 4. Document annual review process | `docs/vendor-risk-register.md` §"Annual review template" | Template for annual vendor security reviews | 0.25 day | ✅ **Done 2026-11-21** — folded into the register rather than a separate file |

**Verification:** Vendor risk register is populated; SOC 2 reports received from critical vendors; DPAs executed.

**Status (verified 2026-11-21): 🟡 PARTIAL (2 of 4 steps).** Step 1 ✅ — `docs/vendor-risk-register.md` now exists, built from `docs/cyber-essentials-readiness.md` §2 plus the real vendor list in `.env.example` (Stripe, email provider, GitHub, Xero/QB/FreeAgent, GlitchTip, HetrixTools, Google, Cloudflare, AI providers, registrar, off-host backup destination, VPS host). It rates each vendor and marks unknowns **TBD** rather than guessing. Steps 2-3 ❌ — no SOC 2 report or DPA has been requested; that work is partly *external* (vendor response time) and partly blocked on the hosting decision. Step 4 ✅.

---

### 5. Backup and Recovery Testing

**Problem:** Backup scripts exist but are manual, not automated, and there is no documented, tested recovery procedure. No RTO/RPO defined.

**SOC 2 Controls Affected:** CC8.2, CC9.2

| Step | File(s) | Action | Effort | Status |
|------|---------|--------|--------|--------|
| 1. Define RTO/RPO | `docs/disaster-recovery.md` | RTO: 4 h; RPO: **24 h** (nightly-dump design — the old "1 h" claim had no mechanism behind it); backup schedule documented | 0.25 day | ✅ **Done 2026-11-21** — §1 with the honest-RPO note; **ratified 2026-11-22** (DR1 closed — owner accepted 24 h as acceptable loss) |
| 2. Automate backups | host cron + `scripts/backup-pg.ps1` / `backup-pg.sh` | Nightly cron on the production host + off-host copy (`BACKUP_OFFHOST_TARGET`) | 0.5 day | ⏳ Blocked on hosting decision (`docs/production-runbook.md` §1). **No `backup.yml`** — workflows are frozen until deploy |
| 3. Create restore procedure | `docs/production-runbook.md` §3, `scripts/restore-pg.ps1`, `restore-files.ps1` | Step-by-step: stop app, verify checksum, restore, verify integrity, restart | 0.5 day | ✅ Done — runbook §3 + both restore scripts (checksum-verified before any destructive step) |
| 4. Test restore procedure | `scripts/restore-drill.ps1` | Perform test restore into a throwaway DB; document result; schedule monthly | 0.5 day | ✅ **First drill PASSED 2026-11-21** (exit 0, checksum verified, row in `docs/disaster-recovery.md` §6); monthly cadence prescribed |
| 5. Implement backup integrity verification | `scripts/checksum.ps1` | SHA-256 sidecar per artefact; verify before every restore | 0.25 day | ✅ **Done 2026-11-21** — wired into backup-pg/backup-files (.ps1 + .sh) and all three restore paths; mismatch = abort before the destructive step |

**Verification:** Backup runs on a schedule; restore procedure tested successfully in dev; checksums match after restore.

**Status (verified 2026-11-21): 🟡 PARTIAL (4 of 5 steps).** Steps 1, 3, 4, 5 ✅ — **the first drill ran and PASSED 2026-11-21** (exit 0, SHA-256 verified pre-restore, `qtt_restore_drill` dropped; row recorded in `docs/disaster-recovery.md` §6), converting the newest backup from hypothesis to evidence. Step 2 ⏳ blocked on hosting (deliberately no `backup.yml` — workflow files are frozen until deploy). Remaining gap: older backups (Sep 10 → Nov 8) are still unproven; the monthly cadence in the runbook covers them over time.

---

## Tier 2 -- High-Priority Gaps

### 6. Formal Change Management Procedure

**Problem:** No documented peer review requirements, deployment approval process, or change ticket system.

**SOC 2 Controls Affected:** CC8.1

| Step | File(s) | Action | Effort | Status |
|------|---------|--------|--------|--------|
| 1. Document change management process | `docs/change-management.md` | Change classification; approval requirements; deployment gates; rollback; evidence list | 0.5 day | ✅ **Done 2026-11-21** — includes the honest CC8.1 gap analysis + §3 options A/B/C |
| 2. Enforce PR reviews in GitHub | GitHub repo settings | Branch protection on main; require status checks | 0.25 day | ⏳ **Open decision** — verified `404 Branch not protected` (API, 2026-11-21); options A/B/C documented in `docs/change-management.md` §3, **recommendation B** |
| 3. Create deployment runbook | `docs/production-runbook.md` | Pre-deployment checklist; deployment steps; post-deploy verification; rollback | 0.25 day | ✅ Done — §1 commissioning, §7 pre-deploy checklist, Coolify one-click rollback |
| 4. Add post-deploy smoke tests | `src/app/api/health/route.ts` | Extend health check to verify auth, core workflows, integrations | 0.5 day | 🟡 — `/api/health` (liveness, deploy gate) + `/api/v1/health` (deep readiness, `SELECT 1`) exist and are externally monitored, but neither exercises auth/core workflows |

**Verification:** PR without review cannot merge; health check verifies core functionality after deploy.

**Status (verified 2026-11-21): 🟡 PARTIAL (2 of 4 steps).** Steps 1, 3 ✅. Step 4 🟡 as above. Step 2 ⏳ — **no branch protection yet** (GitHub API 2026-11-21: `404 Branch not protected`); this was the deliberate local-first state, but the owner **decided 2026-11-22: Option B** — require PRs + green checks, human (owner) approval before merge, always; the remaining technical step is flipping the repo setting.

---

### 7. Log Retention Policy

**Problem:** No documented log retention schedule. SOC 2 typically requires 12-month retention.

**SOC 2 Controls Affected:** CC7.2

| Step | File(s) | Action | Effort | Status |
|------|---------|--------|--------|--------|
| 1. Define retention policy | `docs/log-retention-policy.md` | Retention schedule for 11 log/record classes with enforcement status per row | 0.25 day | ✅ **Done 2026-11-21** — proposed 12 months for `AuditEvent` (coupled to the observation-window decision, L1) |
| 2. Implement log rotation | `logrotate` on host | 30-day rotate for app + host logs | 0.25 day | ⏳ Blocked on hosting |
| 3. Archive old logs | `docs/log-retention-policy.md` L4 | Compress into the off-host `BACKUP_OFFHOST_TARGET` copy | 0.5 day | ⏳ Blocked on hosting + L4 (no S3/GlitchTier archive vendor chosen — deliberately not assumed) |

**Verification:** Logs older than retention period are archived; no unbounded log growth.

**Status (verified 2026-11-21): 🟡 PARTIAL (1 of 3 steps).** Step 1 ✅ — `docs/log-retention-policy.md` exists with the honest enforcement read: rows 4–9 enforced, **rows 1–3 and 10 not enforced by anything today**. Steps 2-3 ⏳ blocked on hosting. **Key open item: `AuditEvent` grows unbounded and stores `ip` (personal data)** — the owner **decided 2026-11-22** to move the retention basis from a blanket 12 months to **purpose-based UK-law retention (GDPR Art. 5(1)(e))**, starting from the 12-month SOC-2 floor; implementation of the purge is now the remaining work (L1 direction set). Adjacent (not substitutes): `docs/gdpr.md` governs business data; backups self-prune to 14.

---

### 8. Escalation Matrix

**Problem:** Single-operator model with no defined backup responder or escalation path.

**SOC 2 Controls Affected:** CC7.2

| Step | File(s) | Action | Effort | Status |
|------|---------|--------|--------|--------|
| 1. Define escalation matrix | `docs/escalation-matrix.md` | Severity → acknowledge/contain timing; escalation ladder rungs 0–4; ICO 72 h path; what to record | 0.25 day | ✅ **Done 2026-11-21** — single-operator model stated as a documented property, backup responder explicitly N/A while solo |
| 2. Create contact list | `docs/emergency-contacts.md` | Vendor channels + secret-location/rotation-blast-radius table; **no secrets in the file** | 0.25 day | 🟡 Structure ✅ — the **Open column (vendor contacts) is still TBD**; that lookup is the remaining work |
| 3. Test escalation process | Quarterly tabletop | Walk a scenario on paper; record in the matrix §5 test table | 0.25 day | ⏳ Not started — first tabletop not yet scheduled |

**Verification:** Escalation matrix documented; backup responder confirmed; quarterly test scheduled.

**Status (verified 2026-11-21): 🟡 PARTIAL (1.5 of 3 steps).** Steps 1 ✅ and 2 half ✅ — `docs/escalation-matrix.md` (SEV timing, rungs, tabletop record) and `docs/emergency-contacts.md` (contacts + rotation blast radius) both exist. The prior state (`SECURITY.md` severity ladder alone) is superseded. Remaining: fill the vendor-contact column in §1 of the contacts file (blocked partly on hosting for the VPS row), and run the first tabletop (§5).

---

## Tier 3 -- Medium Improvements

### 9. Centralized Log Aggregation

**Problem:** Structured JSON logs go to console only. No centralized log management.

| Step | File(s) | Action | Effort | Status |
|------|---------|--------|--------|--------|
| 1. Configure log aggregation | GlitchTip / external service | Error tracking + structured log ingestion | 1 day | 🟡 GlitchTip ingests errors (server + client + unhandled); no full log aggregation (only greppable JSON lines) |
| 2. Document log query procedures | `docs/log-query-runbook.md` | Query by x-request-id, user, time; SQL recipes for `AuditEvent` | 0.5 day | ✅ **Done 2026-11-21** — join-key explanation, 3 recipes, GlitchTip + audit SQL, known-gap table |
| 3. Implement log-based alerting | GlitchTip / HetrixTools | Alerts for error spikes, unusual auth patterns | 0.5 day | 🟡 Error spikes + uptime covered; **auth-pattern alerting missing** (§3 of the runbook names the gap) |

**Status (verified 2026-11-21): 🟡 PARTIAL.** Step 2 ✅ — `docs/log-query-runbook.md` exists. Step 1 🟡 as above; step 3 🟡 as above. Note: the free tier (1k events/mo) throttles — a quota problem, not a wiring problem.

---

### 10. Security Event Persistence

**Problem:** Behavioral guard and rate limit decisions are in-memory only and reset on redeploy.

| Step | File(s) | Action | Effort |
|------|---------|--------|--------|
| 1. Persist guard decisions | `src/server/security-guard.ts`, Prisma schema | Write throttle/ban events to AuditEvent table | 1 day |
| 2. Persist rate limit rejections | `src/server/rate-limit.ts`, Prisma schema | Log rate limit rejections to AuditEvent or dedicated table | 0.5 day | ✅ **Done 2026-11-22** — `security.rate_limited` written once per fixed window per bucket via `rateLimitHeaders`, best-effort |
| 3. Add security dashboard | `src/app/api/security/route.ts` | Admin endpoint to view guard stats, rate limit rejections, security events | 1 day | ✅ **Done 2026-11-22** — `GET /api/security` returns aggregate-only counts (8 security actions), guard stats, limiter stats; uses existing `audit:read` permission |

**Status (verified 2026-11-22): 🟡 → ✅ PARTIAL RESOLVED.** Step 1 largely done — `auth.guard_blocked` / `ai.guard_blocked` are first-class `AuditEvent` actions (persisted with null tenancy since migration `20260923090000`, mirrored to structured logs, filterable in the in-app audit UI). Step 2 ✅ done 2026-11-22 (audit persistence added in `src/server/rate-limit.ts`; audit UI label added in `src/app/api/audit/route.ts`). Step 3 ✅ done 2026-11-22 (aggregate-only `GET /api/security`). **Still missing:** the escalation ladder itself stays in-memory (documented single-instance seam), and rate-limit/guards survive restart only via audit rows (by design).

---

## Remaining Work Plan

The original day-by-day phase plan is retired — most of its steps are done or
blocked on decisions rather than effort. What is left, grouped by what it
actually needs:

### Needs an owner decision (no code) — **mostly closed 2026-11-22**

| # | Decision | Blocks | Status |
|---|---|---|---|
| D1 | Branch protection option A / B / C (`docs/change-management.md` §3, recommend **B**) | CC8.1 evidence | ✅ **DECIDED 2026-11-22** — owner chose **B** (PRs required, green checks, owner approval before merge); remaining step = flip the repo setting (policy now settled) |
| D2 | Ratify RTO/RPO — accept **RPO 24 h** or fund hourly dumps / PITR (`docs/disaster-recovery.md` §1) | DR1 | ✅ **DECIDED 2026-11-22** — owner accepted **RPO 24 h** (nightly backup / every-24h starting); roadmap's 1 h claim withdrawn |
| D3 | Ratify `AuditEvent` retention (proposed 12 months, `docs/log-retention-policy.md` L1) before any purge is built | L1, L2 | ✅ **DECIDED 2026-11-22** — owner chose **purpose-based UK-law retention** (GDPR Art. 5(1)(e)) with the 12-month SOC-2 floor as starting point; implementation work now directed (L1) |
| D4 | Audit scope + observation window length (couples to D3) | realistic Type II timing | ⏳ Open — owner decision pending |
| D5 | Attachment encryption route: S3 SSE vs encrypted volume | roadmap #1 step 5 | ⏳ Open — owner decision pending |
| D6 | Cyber Essentials timing (faster signal than SOC 2 — see `docs/cyber-essentials-readiness.md`) | — | ⏳ Open — owner decision pending |

Closed decisions are recorded in: `docs/disaster-recovery.md` §1 (RPO), `docs/change-management.md` §3 (branch protection), `docs/log-retention-policy.md` §2 (retention basis).

### Needs consent (one-shot)

| # | Action | Blocks |
|---|---|---|
| ~~C1~~ | ~~`npm run restore:drill`~~ ✅ **done 2026-11-21** (PASSED, recorded in `docs/disaster-recovery.md` §6) | closed — next drill monthly |

### Blocked on hosting commissioning (do together, at deploy)

Nightly backup cron + off-host copy · `sslmode=require` verification ·
logrotate (L3) · log archive path (L4) · deploy health gate · VPS row in the
vendor register (V4/V5) · re-enable paused ops agents (`npm run deploy:reenable`).

### Not started (independent work)

| # | Item | Notes |
|---|---|---|
| N1 | Request SOC 2 reports + DPAs (V1–V3) | partly external (vendor response time) |
| N2 | Fill `docs/emergency-contacts.md` §1 Open column | the 3 a.m. lookup test |
| N3 | First tabletop exercise (`docs/escalation-matrix.md` §5) | quarterly thereafter |
| N4 | Auth-pattern alerting (sign-in spike → page) | roadmap #9 step 3 |
| N5 | Phase-3 code items: rate-limit rejections → `AuditEvent`, `/api/security` dashboard | ✅ **DONE 2026-11-22** — both implemented + tested (`security.rate_limited` persisted once per window per bucket; aggregate-only `GET /api/security`); escalation-ladder in-memory seam remains a documented single-instance limitation |
| N6 | First restore drill record + first vendor annual review | evidence rows |

> **Workflow freeze:** no `.github/workflows/*` file may be created or edited
> until the deploy push — that includes the old plan's `backup.yml` and
> `deploy.yml`. Backups run as host cron instead (`docs/production-runbook.md` §2).

---

## Verification Checklist

After completing remediation, verify all of the following:

**Verified 2026-11-21 (14/24):**
- [x] Sentry email alerts are configured and firing — GlitchTip Project Alert → email, end-to-end tested 2026-09-23
- [x] Uptime monitoring is active on `/api/health` — HetrixTools, two 1-min monitors, verified 2026-09-23
- [x] CI workflow runs lint, typecheck, test, audit on every PR — `ci.yml`, green on `4710887`
- [x] Security scanning workflow runs gitleaks and npm audit weekly — `security.yml` (+ semgrep SAST job), green on `4710887`
- [x] `SECURITY.md` / `docs/security.md` accurately reflect actual controls (no aspirational claims) — Neon/SQLite/aspirational-encryption claims removed 2026-11-21
- [x] Deployment runbook created — `docs/production-runbook.md` (§1–7 incl. pre-deploy security checklist)
- [x] Restore procedure documented — `docs/production-runbook.md` §3 + `restore-pg.ps1` / `restore-files.ps1` / `restore-drill.ps1`
- [x] Escalation severity ladder defined — `SECURITY.md` incident runbook + `docs/escalation-matrix.md` (SEV timing, rungs, tabletop record)
- [x] Vendor risk register populated with all third-party services — `docs/vendor-risk-register.md`, 15 rows *(new 2026-11-21)*
- [x] RTO/RPO defined and documented — `docs/disaster-recovery.md` §1, truthful RPO 24 h *(new; ratified 2026-11-22)*
- [x] Change management process documented — `docs/change-management.md` *(new; branch-protection decision made 2026-11-22 — Option B)*
- [x] Log retention policy documented with specific periods — `docs/log-retention-policy.md`, 11 classes *(new; enforcement mostly not built, §4 says so)*

**Still open (10/24):**
- [ ] PostgreSQL connections use `sslmode=require` (prod host not commissioned — verify at deploy, 3-step check in `docs/security.md`)
- [ ] Backup files are encrypted (age on the `.sh` path only; restore has no decrypt path — `docs/disaster-recovery.md` §5)
- [ ] Deployment workflow deploys to the host with health check gate (blocked on hosting decision)
- [ ] SOC 2 reports received from Stripe, Resend *(V1)*
- [ ] DPAs executed with vendors processing customer data *(V2/V3)*
- [ ] Backup workflow runs daily automatically (hosting-blocked; deliberately no `backup.yml`)
- [x] Restore procedure tested successfully — **first drill PASSED 2026-11-21** (`npm run restore:drill`, exit 0, recorded in `docs/disaster-recovery.md` §6)
- [x] Backup checksums verified after restore — drill verified the SHA-256 sidecar pre-restore, restored, and passed *(was: open)*
- [x] PR reviews enforced in GitHub branch protection (verified 404 no-protection — policy **decided 2026-11-22: Option B**, PRs + green checks + owner approval before merge; remaining technical step = flip the repo setting)
- [ ] Post-deploy smoke tests verify core functionality (health checks cover liveness + DB only)
- [ ] Log rotation configured (hosting-blocked, L3)
- [ ] Emergency contact list created **and filled in** — `docs/emergency-contacts.md` exists; §1 Open column still TBD (N2)

---

## Cost Estimate

| Item | Cost |
|------|------|
| GlitchTip (error tracking, self-hosted or cloud free tier — 1k events/mo) | $0 |
| HetrixTools (uptime, 2 monitors on free tier) | $0 |
| GitHub Actions (private repo, 2,000 min/month) | $0 |
| `age` / SHA-256 checksums (backup integrity + optional encryption) | $0 |
| Production VPS (recommended: Hostinger UK / Civo / Lightsail — hosting decision open) | ~£4–8/month |
| Off-host backup copy (same jurisdiction, `docs/gdpr.md`) | $0–£2/month |
| **Cyber Essentials** self-assessment (IASME, faster signal than SOC 2 — optional but recommended) | **~£320 one-off** |
| SOC 2 Type II audit engagement (when the observation window opens) | not yet quoted — £10k+ range typical for a solo SaaS |
| **Total running cost** | **≈ £5–10/month + one-off certification fees** |

---

## SOC 2 Control Mapping

| SOC 2 Control | Tier 1 Items | Tier 2 Items |
|---------------|--------------|--------------|
| CC6.1 (Logical Access) | #1 Encryption at Rest | -- |
| CC6.2 (Access Enforcement) | #1 Encryption at Rest | -- |
| CC7.1 (System Monitoring) | #1 Encryption at Rest | #9 Centralized Logs |
| CC7.2 (Anomaly Detection) | #2 Incident Alerting | #7 Log Retention, #8 Escalation |
| CC8.1 (Change Management) | #3 CI/CD Pipeline | #6 Change Management |
| CC8.2 (Disaster Recovery) | #5 Backup & Recovery | -- |
| CC9.1 (Vendor Risk) | #4 Vendor Assessments | -- |
| CC9.2 (Risk Management) | #5 Backup & Recovery | -- |

---

## Next Steps

1. ~~**Make the owner decisions**~~ ✅ **made 2026-11-22** — D1 branch protection → **B** (PRs + green checks + owner approval before merge); D2 RPO → **24 h** ratified; D3 `AuditEvent` retention → **purpose-based UK-law** retention. Remaining open decisions: D4 audit scope/window, D5 attachment encryption route, D6 Cyber Essentials timing (see "Needs an owner decision")
2. ~~**Consent to the first restore drill**~~ ✅ **done 2026-11-21** — the newest backup is proven restorable (14/24 checklist); keep the monthly cadence
3. **Fill the emergency-contact Open column** (N2) and schedule the first tabletop (N3) — cheap, self-contained
4. **Commission hosting** — unblocks the whole "hosting-blocked" cluster at once (backups cron, `sslmode=require` verify, logrotate, off-host copy)
5. **Start vendor evidence collection** (N1) — partly external, so start early even though it is not urgent
6. **Engage a SOC 2 auditor** for readiness assessment once D4 fixes the observation window — a Type II report needs **3–12 months of operating evidence**; earliest realistic report mid-2027. Consider Cyber Essentials (£320) as the faster interim signal
7. **Quarterly review** — tabletop exercises + `docs/vendor-risk-register.md` annual review