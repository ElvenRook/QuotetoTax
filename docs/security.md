# Security Configuration

This document describes the security controls implemented in QuotetoTax, including encryption, authentication, and data protection measures.

---

## Encryption

### In Transit

**Status: Enforced**

All database connections use SSL/TLS encryption via the `sslmode=require` parameter in the PostgreSQL connection string. This ensures:

- All data transmitted between the application and database is encrypted
- Protection against man-in-the-middle attacks
- Compliance with SOC 2 CC6.1 (Logical and Physical Access Controls)

**Configuration:**
- PostgreSQL connection strings include `?sslmode=require`
- Railway-managed Neon databases enforce SSL by default
- Local development with SQLite does not require SSL (file-based storage)

**Verification:**
```bash
# Check current DATABASE_URL includes sslmode=require
echo $DATABASE_URL | grep sslmode=require
```

### At Rest

**Status: Managed by infrastructure provider**

| Environment | Provider | Encryption at Rest |
|-------------|----------|-------------------|
| Production | Neon PostgreSQL | Enabled by default (AES-256) |
| Development | SQLite | Not encrypted (local file system) |
| Attachments | Railway Volume | Mounted volume; encryption depends on host |
| Backups (Neon) | Neon Snapshots | Encrypted at rest |
| Backups (local) | SQLite backups | Not encrypted (raw file copies) |

**Neon Encryption:**
- Neon encrypts all data at rest by default using AES-256
- Encryption keys are managed by Neon's infrastructure
- Snapshots and backups inherit the same encryption
- See [Neon Security Documentation](https://neon.tech/docs/security/security-overview) for details

**Local Development:**
- SQLite databases (`prisma/dev.db`, `prisma/e2e.db`) are not encrypted
- Local backup files (`backups/`) are not encrypted
- For SOC 2 compliance, production data must never be stored locally unencrypted

### Attachment Storage

**Status: Filesystem-based**

Attachments are stored in the `STORAGE_DIR` directory (default: `./data/attachments`). In production, this is mounted as a Railway volume at `/data/attachments`.

**Current limitations:**
- No server-side encryption for stored files
- Files served with `X-Content-Type-Options: nosniff` and private cache headers
- Path traversal protection via random server-generated filenames

**Backups:**
- Database: `npm run db:backup` runs `pg_dump -Fc` of the local PostgreSQL database into `backups/backup-<stamp>/qtt_dev.dump` (keeps the 14 most recent) plus the attachment-file zip below; restore with `npm run db:restore [dump-or-dir]` (drops and recreates the `public` schema first — stop the dev server so no connection blocks it).
- Files: `npm run files:backup` zips `STORAGE_DIR` into `backups/files-<stamp>.zip` (keeps the 14 most recent); it also runs automatically as part of `npm run db:backup`. Restore with `npm run files:restore` (the current directory is moved aside to `<STORAGE_DIR>.pre-restore-<stamp>`, never deleted).

**Future enhancement:**
- Migrate to S3-compatible object storage with server-side encryption (SSE)
- See SOC 2 roadmap Tier 1, Item 1 for implementation details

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

### Two-Factor Authentication (2FA)

| Setting | Value | Description |
|---------|-------|-------------|
| Method | TOTP (Time-based One-Time Password) | Compatible with Google Authenticator, Authy, etc. |
| Enforcement | Optional | Enable via `REQUIRE_2FA=true` environment variable |
| Grace period | 7 days | Time for existing users to set up 2FA when enforcement is enabled |
| Backup codes | 10 single-use codes | Stored encrypted in database |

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

**Status: Per-business daily budget (audit §15, AI-02)**

| Control | Value |
|---------|-------|
| Variable | `AI_DAILY_LIMIT` (default 200) |
| Scope | Provider-backed generations per business per UTC day — `/api/ai`, floor-plan detect and receipt OCR share the budget |
| Free paths | Offline generation and privacy mode are never counted (they make no provider call) |
| On breach | 429 + `ai.quota_exceeded` audit row (checked before any provider request) |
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
| `SmsRecord` | All sent SMS messages |
| `AiGeneration` | All AI interactions with prompts and outcomes |

**Captured events:**
- Authentication events (sign-in, sign-out, password reset, 2FA)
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
| Build isolation | Railway build environment |
| Source verification | GitHub repository; Actions pinned by commit SHA, `postgres:17` pinned by digest |

---

## Backup and Recovery

### Production (Neon)

| Aspect | Configuration |
|--------|---------------|
| Provider | Neon managed backups |
| Retention | 7 days (configurable) |
| Encryption | At rest (AES-256) |
| Restore | Via Neon console or API |
| RTO | 4 hours (estimated) |
| RPO | 1 hour (point-in-time recovery) |

### Development (SQLite)

| Aspect | Configuration |
|--------|---------------|
| Script | `scripts/backup-db.ps1` |
| Retention | 14 most recent backups |
| Encryption | Not encrypted (local files only) |
| Restore | `scripts/restore-db.ps1` |

**⚠️ Important:** Local backup files must never contain production data. Production data resides exclusively on Neon.

---

## Incident Response

### Severity Levels

| Level | Example | Response |
|-------|---------|----------|
| SEV-1 | Credential compromise, data exfiltration | Rotate secrets, revoke sessions, inspect DB |
| SEV-2 | Abuse, partial outage | Contain via rate limits, investigate audit log |
| SEV-3 | Low-risk anomaly | Log, monitor, review at maintenance window |

### Contact Information

| Role | Contact |
|------|---------|
| Primary responder | [Owner name/contact] |
| Backup responder | [Backup contact] |
| Railway support | support@railway.app |
| Neon support | support@neon.tech |

### Playbooks

- `docs/playbook/ddos.md` — DDoS and abuse response
- `docs/playbook/alerting.md` — Alerting configuration and procedures

---

## SOC 2 Compliance Mapping

| SOC 2 Control | Status | Evidence |
|---------------|--------|----------|
| CC6.1 (Logical Access) | ✅ | RBAC, 2FA, session management |
| CC6.2 (Access Enforcement) | ✅ | Authorization checks on every mutation |
| CC6.3 (Role-Based Access) | ✅ | Owner/admin/member roles with granular permissions |
| CC6.6 (System Boundaries) | ✅ | CSP, rate limiting, behavioral guard |
| CC6.7 (Data Transmission) | ✅ | SSL/TLS encryption for database connections |
| CC7.1 (System Monitoring) | ✅ | Audit logging, structured logs, error tracking |
| CC7.2 (Anomaly Detection) | ⚠️ | Behavioral guard; alerting needs configuration |
| CC8.1 (Change Management) | ⚠️ | CI/CD needs documentation; deployment process exists |
| CC8.2 (Disaster Recovery) | ⚠️ | Neon backups exist; RTO/RPO documentation needed |
| CC9.1 (Vendor Risk) | ⚠️ | Vendor register needed; critical vendors documented |

**Legend:** ✅ Implemented | ⚠️ Partial | ❌ Not implemented

---

## Known Limitations

1. **Email verification disabled** — Signup keeps friction low; identity verified at sign-in
2. **No WAF/edge rate limiting** — App-level protections in place; Cloudflare free plan recommended
3. **Single-instance deployment** — Rate limiting and guard state are in-memory only
4. **SQLite not encrypted** — Local development only; production uses encrypted Neon
5. **Attachments not encrypted** — Filesystem storage; S3 with SSE recommended for SOC 2
6. **AI prompt retention by external providers** — when an OpenAI-compatible provider is configured, prompts/inputs leave the machine and are subject to that provider's retention policy; privacy mode (`aiPrivacyMode`) is the opt-out (offline stub, no provider call) — audit §15, AI-09

---

## References

- [Neon Security Overview](https://neon.tech/docs/security/security-overview)
- [Better Auth Documentation](https://www.better-auth.com/docs)
- [Prisma Security](https://www.prisma.io/docs/orm/more/comparisons/prisma-and-other-orms#security)
- [SOC 2 Type II Criteria](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2)

---

*Last updated: September 2026*
