# SOC 2 Type II Implementation Roadmap

**Application:** QuotetoTax
**Date:** September 2026
**Current Status:** Strong foundational security controls, 4 critical operational gaps blocking certification (1 of 5 already resolved)
**Estimated Remediation Timeline:** 3-4 weeks
**Target:** SOC 2 Type II readiness for certification engagement

---

## Executive Summary

QuotetoTax has strong foundational security controls:
- RBAC with 30+ permissions across 20+ resource types
- Better Auth with 2FA, scrypt hashing, 2h idle / 12h absolute sessions with browser-session cookies
- Audit logging across 17+ mutation sites
- Behavioral guard with adaptive escalation
- Per-request CSP with nonce-based script-src
- Rate limiting on all sensitive endpoints

However, 5 critical operational controls are missing that would block SOC 2 certification. This roadmap provides a phased approach to remediation. **Update:** Encryption in transit (PostgreSQL SSL) is already configured via Neon's default `sslmode=require` parameter — documented in `docs/security.md`.

---

## Tier 1 -- Critical Blockers

### 1. Encryption at Rest

**Problem:** SQLite stores data in plaintext files. PostgreSQL depends entirely on the hosting provider. Attachments written to filesystem unencrypted. Backups are raw file copies.

**SOC 2 Controls Affected:** CC6.1, CC6.2, CC7.1

| Step | File(s) | Action | Effort | Status |
|------|---------|--------|--------|--------|
| 1. Configure PostgreSQL SSL | `prisma/schema.prisma`, `src/lib/env.ts` | Ensure DATABASE_URL includes `?sslmode=require`; add validation | 0.5 day | ✅ Complete — Neon connection string includes `sslmode=require` |
| 2. Document encryption config | `docs/security.md` | Create security docs covering encryption at rest/in transit, key management, backup key rotation | 0.5 day | ✅ Complete — `docs/security.md` created |
| 3. Update .env.example | `.env.example` | Document PostgreSQL SSL requirement | 0.25 day | ✅ Complete — Updated with SSL documentation |
| 4. Encrypt backup files | `scripts/backup-db.ps1`, `scripts/backup-neon.ps1`, `.env.example` | Add GPG encryption step (`gpg -c`) before writing to backups; add `BACKUP_ENCRYPTION_KEY` env var | 0.5 day | ⏳ Pending — Local dev backups only; production backups managed by Neon |
| 5. Migrate attachments to encrypted storage | `src/server/storage.ts`, `src/lib/env.ts` | Add S3-compatible object storage with SSE; add `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | 1-2 days | ⏳ Pending |

**Verification:** Restore from encrypted backup; confirm PostgreSQL connection uses SSL; upload and retrieve test attachment from S3.

---

### 2. Out-of-Band Incident Alerting

**Problem:** `docs/playbook/alerting.md` explicitly states: "Out-of-band alerting: Missing. No webhook/email/pager is configured anywhere today."

**SOC 2 Controls Affected:** CC7.2

| Step | File(s) | Action | Effort |
|------|---------|--------|--------|
| 1. Configure Sentry email alerts | Sentry dashboard | Alert Rules > New Issue > email; Alert Rules > Error rate > 10% over 30 min > email | 0.25 day |
| 2. Add security webhook for guard escalation | `src/server/security-guard.ts`, `src/lib/env.ts` | POST to configurable webhook URL after ban escalation fires; add `SECURITY_ALERT_WEBHOOK` env var | 0.5 day |
| 3. Add uptime monitoring | External service (UptimeRobot/Healthchecks.io) | Monitor `/api/health` every 5 min; alert on non-200 response | 0.25 day |
| 4. Document alerting config | `docs/playbook/alerting.md` | Update with actual configured channels, notification routing, on-call procedures | 0.25 day |

**Verification:** Trigger test ban and confirm webhook fires; stop app and confirm uptime alert within 5 minutes.

---

### 3. CI/CD Pipeline Verification

**Problem:** `SECURITY.md` claims "Dependabot + gitleaks + npm audit via GitHub Actions" but no `.github/` directory exists. This is a material misrepresentation.

**SOC 2 Controls Affected:** CC8.1

| Step | File(s) | Action | Effort |
|------|---------|--------|--------|
| 1. Create CI workflow | `.github/workflows/ci.yml` | lint, typecheck, test, audit on push to main and PRs; Node.js 20+ | 0.5 day |
| 2. Create security scanning workflow | `.github/workflows/security.yml` | gitleaks secret scan + npm audit on weekly schedule and push to main | 0.5 day |
| 3. Create deployment workflow | `.github/workflows/deploy.yml` | Railway deploy on merge to main with health check gate | 0.5 day |
| 4. Update documentation | `SECURITY.md` | Update "Supply chain" section to accurately describe actual pipelines | 0.25 day |

**Verification:** Push test change and confirm CI workflow passes; run security scan manually and confirm green.

---

### 4. Vendor Security Assessments

**Problem:** No documented vendor security assessments, DPAs, or risk register for third-party services that process customer data.

**SOC 2 Controls Affected:** CC9.1

| Step | File(s) | Action | Effort |
|------|---------|--------|--------|
| 1. Create vendor risk register | `docs/vendor-risk-register.md` | List all vendors (Stripe, Resend, Neon, Google, Xero, QuickBooks, FreeAgent, Twilio, Sentry, Cloudflare); data access level; security posture; DPA status; risk rating | 0.5 day |
| 2. Request SOC 2 reports | Email contacts | Contact Stripe (security@stripe.com), Resend (security@resend.com), Neon (support@neon.tech) for SOC 2 Type II reports | 0.25 day |
| 3. Execute DPAs | Legal docs folder | Obtain and execute DPAs with vendors processing EU/UK customer data | 0.5 day |
| 4. Document annual review process | `docs/vendor-review-template.md` | Create template for annual vendor security reviews | 0.25 day |

**Verification:** Vendor risk register is populated; SOC 2 reports received from critical vendors; DPAs executed.

---

### 5. Backup and Recovery Testing

**Problem:** Backup scripts exist but are manual, not automated, and there is no documented, tested recovery procedure. No RTO/RPO defined.

**SOC 2 Controls Affected:** CC8.2, CC9.2

| Step | File(s) | Action | Effort |
|------|---------|--------|--------|
| 1. Define RTO/RPO | `docs/disaster-recovery.md` | RTO: 4 hours (prod); RPO: 1 hour (prod), 24 hours (dev); backup schedule: daily (prod), weekly (dev) | 0.25 day |
| 2. Automate backups | `.github/workflows/backup.yml`, `scripts/backup-db.ps1` | Daily cron workflow; add GPG encryption to backup script | 0.5 day |
| 3. Create restore procedure | `docs/restore-procedure.md`, `scripts/restore-db.ps1` | Step-by-step: stop app, download backup, decrypt, restore, verify integrity, restart, verify functionality | 0.5 day |
| 4. Test restore procedure | Development environment | Perform test restore; document time, integrity verification, functionality; schedule quarterly tests | 0.5 day |
| 5. Implement backup integrity verification | `scripts/backup-db.ps1` | Add SHA256 checksum generation after backup; verify on restore | 0.25 day |

**Verification:** Backup workflow runs daily; restore procedure tested successfully in dev; checksums match after restore.

---

## Tier 2 -- High-Priority Gaps

### 6. Formal Change Management Procedure

**Problem:** No documented peer review requirements, deployment approval process, or change ticket system.

**SOC 2 Controls Affected:** CC8.1

| Step | File(s) | Action | Effort |
|------|---------|--------|--------|
| 1. Document change management process | `docs/change-management.md` | Change classification (standard/normal/emergency); approval requirements; peer review; deployment gates; rollback procedures | 0.5 day |
| 2. Enforce PR reviews in GitHub | GitHub repo settings | Branch protection on main; require PR reviews; require status checks; require up-to-date branches | 0.25 day |
| 3. Create deployment runbook | `docs/deployment-runbook.md` | Pre-deployment checklist; deployment steps; post-deployment verification; rollback procedure | 0.25 day |
| 4. Add post-deploy smoke tests | `src/app/api/health/route.ts` | Extend health check to verify database connectivity, auth, core workflows, integrations | 0.5 day |

**Verification:** PR without review cannot merge; health check verifies core functionality after deploy.

---

### 7. Log Retention Policy

**Problem:** No documented log retention schedule. SOC 2 typically requires 12-month retention.

**SOC 2 Controls Affected:** CC7.2

| Step | File(s) | Action | Effort |
|------|---------|--------|--------|
| 1. Define retention policy | `docs/log-retention-policy.md` | Structured JSON logs: 12 months; AuditEvent: 7 years; Sentry: 90 days; Backups: 14 days (SQLite), 7 days (Neon); Email records: 12 months | 0.25 day |
| 2. Implement log rotation | Platform config or `logrotate` | Configure retention in Railway/Neon; set up logrotate for self-hosted | 0.25 day |
| 3. Archive old logs | `scripts/archive-logs.ps1` | Compress with GPG; upload to S3 Glacier; delete originals; monthly schedule | 0.5 day |

**Verification:** Logs older than retention period are archived; no unbounded log growth.

---

### 8. Escalation Matrix

**Problem:** Single-operator model with no defined backup responder or escalation path.

**SOC 2 Controls Affected:** CC7.2

| Step | File(s) | Action | Effort |
|------|---------|--------|--------|
| 1. Define escalation matrix | `docs/escalation-matrix.md` | Primary responder (owner); backup responder (trusted contact); vendor contacts (Railway, Neon, Stripe, Sentry); response time expectations; escalation ladder | 0.25 day |
| 2. Create contact list | `docs/emergency-contacts.md` | Secure contact list with phone, email, response time; store securely (password manager or encrypted file) | 0.25 day |
| 3. Test escalation process | Quarterly tabletop | Include escalation verification in quarterly tabletop exercises (per `ddos.md`) | 0.25 day |

**Verification:** Escalation matrix documented; backup responder confirmed; quarterly test scheduled.

---

## Tier 3 -- Medium Improvements

### 9. Centralized Log Aggregation

**Problem:** Structured JSON logs go to console only. No centralized log management.

| Step | File(s) | Action | Effort |
|------|---------|--------|--------|
| 1. Configure log aggregation | Sentry or external service | Set up error tracking + structured log ingestion | 1 day |
| 2. Document log query procedures | `docs/log-query-runbook.md` | Query by x-request-id, user ID, time range | 0.5 day |
| 3. Implement log-based alerting | Sentry/alerting service | Alerts for error rate spikes, unusual auth patterns, performance degradation | 0.5 day |

---

### 10. Security Event Persistence

**Problem:** Behavioral guard and rate limit decisions are in-memory only and reset on redeploy.

| Step | File(s) | Action | Effort |
|------|---------|--------|--------|
| 1. Persist guard decisions | `src/server/security-guard.ts`, Prisma schema | Write throttle/ban events to AuditEvent table | 1 day |
| 2. Persist rate limit rejections | `src/server/rate-limit.ts`, Prisma schema | Log rate limit rejections to AuditEvent or dedicated table | 0.5 day |
| 3. Add security dashboard | `src/app/api/security/route.ts` | Admin endpoint to view guard stats, rate limit rejections, security events | 1 day |

---

## Implementation Roadmap

### Phase 1: Critical Blockers (Week 1-2)

| Day | Tasks |
|-----|-------|
| Day 1 | Configure PostgreSQL SSL; encrypt backup files |
| Day 2 | Document encryption config; start attachment encryption |
| Day 3 | Configure Sentry alerts; add security webhook; add uptime monitoring; update alerting docs |
| Day 4 | Create CI workflow; create security scanning workflow |
| Day 5 | Create deployment workflow; update SECURITY.md; create vendor risk register; request SOC 2 reports |
| Day 6 | Execute DPAs; create vendor review template; define RTO/RPO |
| Day 7 | Automate backups; create restore procedure |
| Day 8 | Test restore procedure; implement backup integrity verification |

### Phase 2: High-Priority Gaps (Week 3)

| Day | Tasks |
|-----|-------|
| Day 9 | Document change management process; enforce PR reviews; create deployment runbook |
| Day 10 | Add post-deploy smoke tests; define log retention policy; implement log rotation |
| Day 11 | Archive old logs; define escalation matrix; create contact list; test escalation |

### Phase 3: Medium Improvements (Week 4, Optional)

| Day | Tasks |
|-----|-------|
| Day 12-13 | Configure centralized log aggregation; document log query procedures |
| Day 14-15 | Persist security events to audit log; add security dashboard |

---

## Verification Checklist

After completing remediation, verify all of the following:

- [ ] PostgreSQL connections use `sslmode=require`
- [ ] Backup files are encrypted with GPG (verify with `gpg -d`)
- [ ] Sentry email alerts are configured and firing
- [ ] Uptime monitoring is active on `/api/health`
- [ ] CI workflow runs lint, typecheck, test, audit on every PR
- [ ] Security scanning workflow runs gitleaks and npm audit weekly
- [ ] Deployment workflow deploys to Railway with health check gate
- [ ] `SECURITY.md` accurately reflects actual controls (no aspirational claims)
- [ ] Vendor risk register is populated with all third-party services
- [ ] SOC 2 reports received from Stripe, Resend, Neon
- [ ] DPAs executed with vendors processing customer data
- [ ] RTO/RPO defined and documented
- [ ] Backup workflow runs daily automatically
- [ ] Restore procedure documented and tested successfully
- [ ] Backup checksums verified after restore
- [ ] Change management process documented
- [ ] PR reviews enforced in GitHub branch protection
- [ ] Deployment runbook created
- [ ] Post-deploy smoke tests verify core functionality
- [ ] Log retention policy documented with specific periods
- [ ] Log rotation configured
- [ ] Escalation matrix documented with backup responder
- [ ] Emergency contact list created and stored securely

---

## Cost Estimate

| Item | Cost |
|------|------|
| Sentry (error tracking) | Free tier (5k events/month) |
| UptimeRobot/Healthchecks.io | Free tier (50 monitors) |
| Neon Object Storage (if used) | ~$5/month for 10GB |
| GPG encryption | Free (built into Linux/macOS) |
| GitHub Actions | Free for public repos; 2,000 min/month for private |
| **Total additional cost** | **$0-$5/month** |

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

1. **Assign ownership** -- Who will implement each item?
2. **Prioritize Tier 1** -- These are certification blockers
3. **Allocate time** -- 3-4 weeks for full remediation
4. **Schedule verification** -- When will you confirm each control is working?
5. **Engage SOC 2 auditor** -- Once Tier 1 and 2 are complete, engage an auditor for readiness assessment
6. **Quarterly review** -- Schedule quarterly tabletop exercises and vendor reviews