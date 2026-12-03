# Security Configuration

This document describes the security controls implemented in QuotetoTax, including encryption, authentication, and data protection measures.

---

## Encryption

### In Transit

**Status: production target — not yet verifiable (hosting not commissioned)**

The database is **PostgreSQL 17** (there is no SQLite and no Neon — older
copies of this section claimed both; they were wrong).

| Environment | Transport | Why |
|---|---|---|
| Local development | `sslmode=disable` | Loopback only, no network exposure (`.env.example`) |
| **Production** | **`sslmode=require`** | **Must be set and verified at deploy** — open checklist item in `docs/soc2-implementation-roadmap.md` |
| Browser ↔ app | HTTPS only, HSTS | Prod-gated in `src/lib/security-headers.ts`; TLS terminates at the Coolify proxy (Traefik + Let's Encrypt) |

**Verification (run against the production URL once commissioned):**

```bash
# 1. the connection string must carry sslmode=require
echo "$DATABASE_URL" | grep sslmode=require

# 2. the database must actually refuse a non-SSL connection
PGSSLMODE=disable psql "$DATABASE_URL" -c 'select 1'   # must fail

# 3. the app must be served over https with HSTS
curl -sI https://<prod-host>/api/health | grep -i strict-transport-security
```

### At Rest

**Status: partial — depends on the host, which is not chosen yet**

| Environment | Store | Encryption at rest |
|---|---|---|
| Production database | PostgreSQL 17 on the VPS volume | ❌ not configured yet — encrypted volume **accepted as the route** (D5 decision 2026-11-22); to be enabled at commissioning |
| Local development database | PostgreSQL 17 on this machine | ❌ plaintext (dev data only; never production data) |
| Attachments | `STORAGE_DIR` filesystem | ✅ **encrypted volume** — route decided 2026-11-22 (owner): keep filesystem, encrypt the volume; **dev plaintext (dev data only)** |
| Backups (`backups/`) | `pg_dump` + zip | ❌ **plaintext** — see `docs/disaster-recovery.md` §5 for the open item and why it is not closed |
| Secrets (`.env`, keys) | Host env / password manager | ✅ never in the repo (gitleaks pre-commit + `security.yml`) |

**Honest summary for an auditor:** transport encryption in transit is designed
and gated but unverified until production exists; **encryption at rest is not
implemented for the database, attachments or backups.** Do not describe it as
"managed by the infrastructure provider" until a provider is actually chosen
and its encryption is confirmed in writing.

### Attachment Storage

**Status: Filesystem-based, on an encrypted volume**

Attachments are stored in the `STORAGE_DIR` directory (default: `./data/attachments`). In production, this is mounted as a host volume at `/data/attachments`.

**Decision (2026-11-22, D5):** keep the filesystem storage — do **not** migrate to S3 — and **encrypt the host volume** at hosting commissioning. Local development keeps plaintext storage (dev data only; never production data).

**Current limitations:**
- At-rest encryption comes from the encrypted host volume (decision 2026-11-22) — no app-level code change required
- Files served with `X-Content-Type-Options: nosniff` and private cache headers
- Path traversal protection via random server-generated filenames

**Backups:**
- Database: `npm run db:backup` runs `pg_dump -Fc` of the local PostgreSQL database into `backups/backup-<stamp>/qtt_dev.dump` (keeps the 14 most recent) plus the attachment-file zip below; restore with `npm run db:restore [dump-or-dir]` (drops and recreates the `public` schema first — stop the dev server so no connection blocks it).
- Files: `npm run files:backup` zips `STORAGE_DIR` into `backups/files-<stamp>.zip` (keeps the 14 most recent); it also runs automatically as part of `npm run db:backup`. Restore with `npm run files:restore` (the current directory is moved aside to `<STORAGE_DIR>.pre-restore-<stamp>`, never deleted).

**Future enhancement:**
- Migrate to S3-compatible object storage with server-side encryption (SSE) if off-host attachment storage becomes desired — optional, not decided

---

## Authentication

### Better Auth Configuration

| Setting | Value | Description |
|---------|-------|-------------|
| Password hashing | scrypt | Industry-standard key derivation function |
| Minimum password length | 12 characters | Enforced in `src/server/auth.ts` |
| Idle timeout | 2 hours | Revokes the session after inactivity (`SESSION_IDLE_TIMEOUT`, default 7200) |
| Absolute session lifetime | 12 hours | Never extended — no sliding refresh (`SESSION_MAX_AGE`, default 43200) |
| Session cookie lifetime | Browser session | Closing the browser signs out (all sign-in methods) |
| Session freshness | 12 hours | Sensitive operations require recent authentication |
| Cookie prefix | `qtt` | Prevents cookie name conflicts |
| SameSite policy | `lax` | CSRF protection while allowing navigation |
| Secure cookies | HTTPS only | Set when `APP_URL` uses HTTPS |

### Two-Factor Authentication (TOTP) and Passkeys

MFA is **mandatory for every account** — there is no enable/disable switch in
Settings and no bypass path (no env flag, no trusted-device cookie, and the
E2E/QA harnesses enrol and answer a real TOTP).

| Setting | Value | Description |
|---------|-------|-------------|
| Method | TOTP (Time-based One-Time Password) | Compatible with Google Authenticator, 1Password, Authy, etc. |
| Enforcement | Mandatory | Enrolment is forced at `/auth/setup-2fa` before any app route or API is reachable; the password step of every sign-in ends on `/auth/two-factor` |
| Session gate | `Session.mfaVerified` | `requireUser`/`requireApiUser`/`requireOrg` and the SSE stream all assert it (pages redirect, APIs return 403 with a destination) |
| Passkeys | FIDO2/WebAuthn (platform + roaming) | Additional primary credential; authentication uses `userVerification: "required"`, so a verified assertion satisfies MFA. Same-device and USB/NFC security keys supported |
| Backup codes | 10 single-use codes | Stored encrypted; usable from the challenge page; regenerable from Settings → Security behind a password prompt |
| Recovery | Operator-run reset | `npm run auth:reset-mfa -- --email <address>` clears the TOTP factor (dry-run by default) and writes an `auth.mfa_reset` audit row. No self-service disable |
| Audit trail | `AiGeneration`-style rows in `AuditEvent` | `auth.mfa_blocked` (gate rejection), `auth.mfa_verified` (ceremony completed), `auth.mfa_reset` (operator reset) |

### OAuth Providers

| Provider | Status | Configuration |
|----------|--------|---------------|
| Google | Optional | `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` |
| Password reset | Optional | Requires `EMAIL_*` configuration |
| Magic link (Client Portal) | Enabled | For client self-service access |

---

## Authorization

### Role-Based Access Control (RBAC)

| Role | Description | Permissions |
|------|-------------|-------------|
| `owner` | Full access | All permissions across the organization |
| `admin` | Elevated access | Manage team, settings, and most resources |
| `member` | Standard access | View and edit assigned resources |

**Permission system:**
- 30+ granular permissions across 20+ resource types
- Enforced server-side via `src/server/rbac.ts`
- Every mutation requires authorization check
- Organization-level isolation via `src/server/org.ts`

### Multi-Tenancy

| Aspect | Implementation |
|--------|----------------|
| Data isolation | Organization-scoped queries via `businessId` |
| Access control | Membership validation on every request |
| Session binding | Sessions tied to active organization |
| Cross-tenant access | Prevented by DAO-level scoping |

---

## Network Security

### Content Security Policy (CSP)

**Status: Per-request nonce-based CSP**

| Directive | Production | Development |
|-----------|------------|-------------|
| `script-src` | `'self' 'nonce-{random}' 'strict-dynamic'` | `'self' 'unsafe-inline' 'unsafe-eval'` |
| `style-src` | `'self' 'unsafe-inline'` | `'self' 'unsafe-inline'` |
| `img-src` | `'self' data: blob:` | `'self' data: blob:` |
| `connect-src` | `'self' {sentry-dsn}` | `'self'` |
| `frame-src` | `challenges.cloudflare.com` | `challenges.cloudflare.com` |

**Implementation:**
- Nonce generated per request in `src/lib/csp.ts`
- Applied via `src/proxy.ts` (Edge middleware)
- `style-src` retains `'unsafe-inline'` due to React/Tailwind style attributes

### Rate Limiting

| Endpoint | Limit | Window |
|----------|-------|--------|
| Sign-in | 5 attempts | 15 minutes per email+IP |
| AI generation (`/api/ai`) | 30 requests | 1 minute per user |
| Floor-plan detection | 5 requests | 1 minute per user |
| Floor-plan generation | 10 requests | 1 minute per user |
| Receipt OCR | 10 requests | 1 minute per user |
| Email sending | 10 emails | 1 minute per user |
| Status check | 30 requests | 1 minute per user |

**Implementation:**
- In-memory fixed-window counters
- Single-instance deployment model
- Returns `Retry-After` header on 429 responses

### Behavioral Guard

**Status: Adaptive escalation ladder**

| Level | Trigger | Action |
|-------|---------|--------|
| Observe | Initial suspicious activity | Log and monitor |
| Throttle | Repeated failed attempts | 429 + `Retry-After` header |
| Ban | Persistent abuse | Temporary IP ban (5min → 30min → 2h → 24h) |

**Signals weighted:**
- Repeated authentication failures count hardest
- AI cost spikes count heavily
- Successful sign-in earns reward (reduces strike count)
- History resets after 24 hours clean

AI rate-limit rejects on `/api/ai`, floor-plan detection and receipt OCR feed the
`ai-spike` signal; guard blocks on those routes emit an `ai.guard_blocked` audit row.

### AI Cost Controls

**Status: Per-business and per-user daily budgets (audit §15, AI-02)**

| Control | Value |
|---------|-------|
| Business variable | `AI_DAILY_LIMIT` (default 200) |
| Business scope | Provider-backed generations per business per UTC day — `/api/ai`, floor-plan detect and receipt OCR share the budget |
| User variable | `AI_USER_DAILY_LIMIT` (default 50) |
| User scope | The same generations per signed-in user per UTC day, across every business that user belongs to; applied on top of the business cap |
| Free paths | Offline generation and privacy mode are never counted (they make no provider call) |
| On breach | 429 + `ai.quota_exceeded` audit row with `scope: "business"` or `scope: "user"` (checked before any provider request) |
| Privacy mode | Vision endpoints return a local stub / 409 *before* any image reaches a provider (AI-01) |
| Retention | Prompts/responses in `AiGeneration` are blanked after 365 days by `npm run db:purge-retired` (dry-run first) — AI-05 |

### Bot Protection

**Status: Optional Cloudflare Turnstile**

| Setting | Configuration |
|---------|---------------|
| Site key | `NEXT_PUBLIC_TURNSTILE_SITE_KEY` |
| Secret key | `TURNSTILE_SECRET_KEY` |
| Affected routes | `/auth/sign-in`, `/auth/sign-up`, `/auth/forgot-password` |
| Behavior | Server-verified challenge before Better Auth processing |

---

## Audit Logging

### Audit Trail

**Status: Comprehensive, append-only**

| Table | Purpose |
|-------|---------|
| `AuditEvent` | User actions, mutations, auth events, security events |
| `EmailRecord` | All sent emails with status tracking |
| `AiGeneration` | All AI interactions with prompts and outcomes |

**Captured events:**
- Authentication events (sign-in, sign-out, password reset, MFA challenge blocked/verified, operator MFA reset)
- Data mutations (create, update, delete for all resources)
- Security events (rate limit hits, guard escalations, blocked attempts)
- System events (email sends, AI generations, share link access)

**No PII in metadata:**
- Audit events contain action, resource type, resource ID, and timestamps
- User identification via `userId` foreign key
- IP addresses logged for auth events only

### Structured Logging

**Status: JSON lines with correlation**

| Field | Description |
|-------|-------------|
| `ts` | ISO 8601 timestamp |
| `level` | Log level (info, warn, error) |
| `context` | Module or feature name |
| `x-request-id` | Unique request identifier for correlation |

**Implementation:**
- `src/lib/log.ts` — structured JSON output
- `x-request-id` generated per request in `src/proxy.ts`
- Correlated across all handlers and services

### Error Tracking

**Status: Optional Sentry/GlitchTip integration**

| Setting | Configuration |
|---------|---------------|
| Server-side | `SENTRY_DSN` |
| Client-side | `NEXT_PUBLIC_SENTRY_DSN` |
| Fallback | Console logging when not configured |

---

## Data Protection

### Input Validation

| Layer | Implementation |
|-------|----------------|
| API routes | Zod schemas for every mutation |
| Client forms | React Hook Form with Zod validation |
| Database | Prisma schema constraints |

**Key validations:**
- Money values stored as integer pence (no floats)
- Percentages stored as basis points (1% = 100bp)
- Email addresses validated via Zod
- Phone numbers normalized to E.164 format

### Output Encoding

| Context | Implementation |
|---------|----------------|
| React rendering | Automatic HTML escaping (no `dangerouslySetInnerHTML`) |
| Email templates | Manual escaping via `escapeHtml()` in `src/lib/email-templates.ts` |
| PDF generation | `@react-pdf/renderer` (no HTML injection) |

### SQL Injection Protection

**Status: Protected by Prisma ORM**

- All database queries use Prisma Client
- Parameterized queries by default
- No raw SQL in application code
- Input validation before database operations

---

## Supply Chain Security

### Dependency Management

| Control | Implementation |
|---------|----------------|
| Lock file | `package-lock.json` committed (reproducible installs) |
| Audit | `npm audit --omit=dev --audit-level=high` in CI (`ci.yml`) + full informational audit (`security.yml`) |
| Secret scanning | Gitleaks via GitHub Actions (`security.yml`, weekly + push/PR) and the local pre-commit hook |
| Dependency updates | Dependabot (weekly npm, monthly github-actions) |
| Signature verification | `npm audit signatures` locally (`npm run security:sigs`) |

### Build Security

| Control | Implementation |
|---------|----------------|
| Node.js version | 20+ required (CI and dev use 24 LTS) |
| Build isolation | isolated build environment |
| Source verification | GitHub repository; Actions pinned by commit SHA, `postgres:17` pinned by digest |

---

## Backup and Recovery

**Full policy:** `docs/disaster-recovery.md` (RTO/RPO, drill record, encryption
open item). Operational commands: `docs/production-runbook.md` §2–3.

| Aspect | Configuration |
|--------|---------------|
| Database dump | `npm run db:backup` → `scripts/backup-pg.ps1` (`pg_dump -Fc`) |
| Attachments | `npm run files:backup` → `scripts/backup-files.ps1` (zip) |
| Retention | 14 most recent of each (self-pruning) |
| Integrity | SHA-256 sidecar per artefact; **verified by every restore path before any destructive step** |
| Encryption | ❌ **not encrypted** — see `docs/disaster-recovery.md` §5 |
| Restore | `npm run db:restore` / `npm run files:restore` (`scripts/restore-pg.ps1`, `restore-files.ps1`) |
| Restore proof | `npm run restore:drill` — throwaway `qtt_restore_drill` DB; **first drill PASSED 2026-11-21** (`docs/disaster-recovery.md` §6) |
| RTO / RPO | 4 h / 24 h proposed (ratification pending — `docs/disaster-recovery.md` §1) |
| Off-host copy | ⏳ pending hosting (`BACKUP_OFFHOST_TARGET`) |

**⚠️ Important:** local backup files must never contain production data —
they are plaintext. Once production exists, keep the off-host copy in the same
jurisdiction (`docs/gdpr.md`).

---

## Incident Response

**In-app procedures:** `/legal/security` (published policy),
`/legal/incident-response` (full response lifecycle), `/legal/breach`
(UK GDPR assessment and notification). Sources: `src/content/legal/*.md`.

### Severity Levels

| Level | Example | Response |
|-------|---------|----------|
| SEV-1 | Credential compromise, data exfiltration | Rotate secrets, revoke sessions, inspect DB |
| SEV-2 | Abuse, partial outage | Contain via rate limits, investigate audit log |
| SEV-3 | Low-risk anomaly | Log, monitor, review at maintenance window |

Severity definitions in the published procedure match this table; it adds
acknowledgement/containment times, the evidence-preservation rule and the
escalation ladder.

### Contact Information

See **`docs/emergency-contacts.md`** (vendor channels + secret locations) and
**`docs/escalation-matrix.md`** (severity → response time → escalation rungs).

| Role | Contact |
|------|---------|
| Primary responder | Owner (sole responder — single-operator model) |
| Backup responder | N/A while solo — re-evaluate when a second contributor joins |
| Vendor / statutory contacts | `docs/emergency-contacts.md` §1 |

### Playbooks

- `docs/playbook/ddos.md` — DDoS and abuse response
- `docs/playbook/alerting.md` — Alerting configuration and procedures

---

## SOC 2 Compliance Mapping

| SOC 2 Control | Status | Evidence |
|---------------|--------|----------|
| CC6.1 (Logical Access) | ✅ | RBAC, mandatory TOTP MFA + passkeys, session management |
| CC6.2 (Access Enforcement) | ✅ | Authorization checks on every mutation |
| CC6.3 (Role-Based Access) | ✅ | Owner/admin/member roles with granular permissions |
| CC6.6 (System Boundaries) | ✅ | CSP, rate limiting, behavioral guard |
| CC6.7 (Data Transmission) | ✅ | SSL/TLS encryption for database connections |
| CC7.1 (System Monitoring) | ⚠️ | Audit logging, structured logs, error tracking + `docs/log-query-runbook.md`; no centralised aggregation yet |
| CC7.2 (Anomaly Detection) | ⚠️ | Behavioural guard; alerting **live and verified 2026-09-23** (GlitchTip + HetrixTools); `docs/escalation-matrix.md` defines response — auth-pattern alert rules still missing |
| CC8.1 (Change Management) | ⚠️ | `docs/change-management.md` documents the pipeline; **branch protection off by design** — open decision, compensating control documented |
| CC8.2 (Disaster Recovery) | ⚠️ | `docs/disaster-recovery.md` sets RTO/RPO (ratification pending); backups + checksums work — **no restore drill has been run** |
| CC9.1 (Vendor Risk) | ⚠️ | `docs/vendor-risk-register.md` drafted from repo evidence — **assurance/DPA collection not started** |

**Legend:** ✅ Implemented | ⚠️ Partial | ❌ Not implemented

---

## Known Limitations

1. **Email verification disabled** — Signup keeps friction low; identity verified at sign-in
2. **No WAF/edge rate limiting** — App-level protections in place; Cloudflare free plan recommended
3. **Single-instance deployment** — Rate limiting and guard state are in-memory only
4. **Nothing encrypted at rest** — database volume and **backups** are plaintext
   today (see open items); attachments are now covered by the decided encrypted
   volume (D5, 2026-11-22). Encryption at rest for the database + backups remains
   an open decision (`docs/disaster-recovery.md` §5, `docs/soc2-implementation-roadmap.md` #1)
5. **Attachments encrypted via volume decision** — the route was decided
   2026-11-22 (encrypted local volume; dev plaintext — dev data only); the
   production volume must actually be encrypted at commissioning
   (`docs/production-runbook.md` §1, `docs/soc2-implementation-roadmap.md` #1)
6. **AI prompt retention by external providers** — when an OpenAI-compatible provider is configured, prompts/inputs leave the machine and are subject to that provider's retention policy; privacy mode (`aiPrivacyMode`) is the opt-out (offline stub, no provider call) — audit §15, AI-09
7. **Backups barely proven** — the first `restore:drill` passed 2026-11-21
   (newest archive proven restorable); older archives remain unproven until
   the monthly cadence covers them (`docs/disaster-recovery.md` §6)
8. **Audit log retention unbounded** — `AuditEvent` has no retention field and
   nothing purges it (`docs/log-retention-policy.md` L1)

---

## References

- [Better Auth Documentation](https://www.better-auth.com/docs)
- [Prisma Security](https://www.prisma.io/docs/orm/more/comparisons/prisma-and-other-orms#security)
- [SOC 2 Type II Criteria](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2)
- `docs/soc2-implementation-roadmap.md` — remediation plan + verification checklist
- `docs/disaster-recovery.md` · `docs/change-management.md` · `docs/vendor-risk-register.md`
- `docs/log-retention-policy.md` · `docs/log-query-runbook.md`
- `docs/escalation-matrix.md` · `docs/emergency-contacts.md`
- In app: `/legal/security` · `/legal/incident-response` · `/legal/breach`

---

*Last updated: November 2026*
