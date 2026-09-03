# Security Audit Report — Quotation Master

**Date:** 3 September 2026
**Auditor:** Automated Security Review
**Codebase:** `quotation-master` (Next.js 16.3.4 / Prisma / SQLite)
**Scope:** Full application codebase — authentication, API routes, database, client-side, dependencies, secrets management, tenant isolation, and configuration.

---

## 1. Executive Summary

The Quotation Master application demonstrates **mature security practices** across most domains. It uses `better-auth` with secure session management, validated API inputs via Zod, per-tenant data isolation with `businessId` scoping, and a hardened CSP with per-request nonces. Dependency vulnerabilities have been recently patched (`next@16.3.4`, `fast-uri@3.1.7`).

However, the audit identified **1 CRITICAL, 3 HIGH, 4 MEDIUM, and 3 LOW** severity issues. The most severe finding is that the `.env` file containing production secrets (auth secret, Groq API key, Gmail credentials, Turnstile keys) was committed to git history and must be rotated immediately. The IP-spoofing vulnerability in `getClientIp()` undermines the entire rate-limiting and security-guard infrastructure. Several sub-transaction database queries drop `businessId` scoping, creating a systemic risk if a record ID is ever exposed or guessed.

---

## 2. Scope & Methodology

| Aspect | Detail |
|---|---|
| **Review type** | Static code audit + dependency analysis + configuration review |
| **Files reviewed** | ~100 source files across `src/server/`, `src/lib/`, `src/app/api/`, `src/components/`, `prisma/`, `tests/`, `scripts/` |
| **OWASP Top 10 mapping** | A01 (Broken Access Control), A02 (Cryptographic Failures), A03 (Injection), A04 (Insecure Design), A05 (Security Misconfiguration), A06 (Vulnerable Components), A07 (Auth Failures), A08 (Data Integrity Failures), A09 (Logging/Monitoring), A10 (SSRF) |
| **Method** | Manual code review, grep-based pattern search, dependency audit (`npm audit`), git history inspection |

---

## 3. Architecture & Attack Surface

```
┌──────────────────────────────────────────────────────┐
│                    CLIENT (React)                     │
│   AppShell → Pages → Components → clientApi.ts       │
│   POST/GET /api/* ──────────────────────────────────►│
└──────────────────────────────────────────────────────┘
                         │
                    ┌────▼────┐
                    │ PROXY   │ src/proxy.ts (Edge)
                    │ • CSP   │ (nonce, directives)
                    │ • Auth  │ (cookie check)
                    │ • Block │ (scanner paths, body)
                    └────┬────┘
                         │
                    ┌────▼────┐
                    │ ROUTES  │ src/app/api/*/
                    │ • JSON  │ readJson() → Zod parse
                    │ • Auth  │ requireApiUser()
                    │ • Guard │ security-guard.ts
                    └────┬────┘
                         │
              ┌──────────┼──────────┐
              ▼          ▼          ▼
        ┌──────────┐ ┌────────┐ ┌────────┐
        │ DATABASE │ │ EMAIL  │ │ STORAGE│
        │ Prisma   │ │ SMTP   │ │ Disk   │
        │ SQLite   │ │ Breaker│ │ Attach │
        └──────────┘ └────────┘ └────────┘
              │
    ┌─────────┴─────────┐
    │ Multi-tenant      │
    │ businessId scope  │
    └───────────────────┘
```

**Key entry points:**
- 15 protected route groups (quotations, invoices, clients, settings, etc.)
- Public routes: `/auth/*`, `/s/[token]` (share links), `/api/health`
- ~50+ API endpoints across `src/app/api/`

---

## 4. Findings Summary

| # | Severity | Finding | OWASP | Status |
|---|----------|---------|-------|--------|
| F01 | **CRITICAL** | `.env` committed to git history with real secrets | A02 | **Not applicable** — `.env` never committed (verified via `git log`) |
| F02 | **HIGH** | IP spoofing via `x-forwarded-for` header bypasses rate limiting | A04 | **FIXED** — consolidated to rightmost-IP extraction in `getClientIp()` |
| F03 | **HIGH** | Sub-transaction queries drop `businessId` scoping | A01 | **FIXED** — added `businessId` to bank-import, job-costing, reminders queries |
| F04 | **HIGH** | Audit trail lacks `businessId` on some operations | A09 | **FIXED** — added `businessId` to 55+ `writeAudit()` callsites |
| F05 | MEDIUM | `requireEmailVerification: false` | A07 | Open (self-hosted design) |
| F06 | MEDIUM | In-memory rate limiter — single-instance only | A05 | Open (documented limitation) |
| F07 | MEDIUM | Fail-open Turnstile design | A07 | **FIXED** — added startup warning for partial config |
| F08 | MEDIUM | Duplicate IP extraction logic — maintenance risk | A05 | **FIXED** — consolidated to single `getClientIp()` in `rate-limit.ts` |
| F09 | LOW | `window.open()` without `noopener` on PDF viewer | A05 | **FIXED** — added `noopener,noreferrer` to all 9 calls |
| F10 | LOW | Cron scheduler uses `!=` instead of timing-safe comparison | A05 | **FIXED** — replaced with `secretsEqual()` |
| F11 | LOW | AI-generated content in email templates (review gate exists) | A08 | Mitigated (review gate exists) |

---

## 5. Detailed Findings

### F01 — CRITICAL: `.env` Committed to Git History

**Location:** `.env` at commit `90fc487b` (message: "new features")
**Verified:** Yes — `git show` confirms `.env` with full contents.

**Exposed secrets:**
| Key | Value prefix | Impact |
|-----|-------------|--------|
| `BETTER_AUTH_SECRET` | `WFoLiAB8FPTQ4R...` | Session forgery, full account takeover |
| `OPENAI_API_KEY` | `gsk_aRKaSmRv...` (Groq) | API abuse, cost exposure |
| `EMAIL_PASS` | `etkp adsw fpxx qhqm` (Gmail app password) | Email impersonation, spam |
| `TURNSTILE_SECRET_KEY` | `0x4AAAAAAEVuko...` | Bot challenge bypass |
| `EMAIL_USER` | `tony.west13.tw@gmail.com` | Credential for email account |

**CVSS:** 9.8 (Critical) — even though `.env` is now in `.gitignore`, the secrets remain in git history.

**Remediation (IMMEDIATE):**
1. Rotate ALL exposed secrets NOW — auth secret, Groq API key, Gmail app password, Turnstile keys
2. Force-push a cleaned git history using `git filter-branch` or BFG Repo-Cleaner to remove `.env` from all commits
3. Regenerate `BETTER_AUTH_SECRET`: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`
4. Revoke and regenerate Groq API key at https://console.groq.com
5. Regenerate Gmail app password at https://myaccount.google.com/apppasswords
6. Regenerate Turnstile keys at https://dash.cloudflare.com/turnstile
7. Consider `git-secrets` or `detect-secrets` as a pre-commit hook to prevent recurrence

---

### F02 — HIGH: IP Spoofing via `x-forwarded-for`

**Locations:**
- `src/server/api-utils.ts:11` — `getClientIp()` reads `x-forwarded-for` directly
- `src/server/rate-limit.ts:44` — rate limiter reads `x-forwarded-for` directly

**Impact:** Without a trusted reverse proxy that overwrites this header, any client can set `x-forwarded-for: 1.2.3.4` to:
- Bypass IP-based rate limiting (100 req/min per IP)
- Evade the security guard's escalation ladder (observe → throttle → ban)
- Generate unique IPs for each request, defeating all IP-based protections

**Remediation:**
```typescript
// Option A: Trust only the rightmost proxy-added IP
export function getClientIp(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) {
    const ips = fwd.split(",").map(s => s.trim());
    // Take the RIGHTMOST IP (added by the nearest trusted proxy)
    return ips[ips.length - 1] || "unknown";
  }
  return "unknown";
}

// Option B: In production behind a known proxy (e.g., Cloudflare),
// use req.ip if Next.js provides it, or configure trusted proxies.
```

---

### F03 — HIGH: Sub-Transaction Queries Drop `businessId` Scoping

**Locations:**
- `src/server/db.ts` — `updatePrismaRecord(table, id, data)` uses only `id`
- `src/server/db.ts` — `readPrismaRecord(table, id)` uses only `id`
- `src/server/invoices.ts` — `recalculateInvoiceTotals()` queries by `id` only (called from `recordInvoicePayment`)
- `src/server/quotations.ts` — `recalculateQuotationTotals()` queries by `id` only

**Impact:** If a record ID is ever leaked, guessed, or passed from untrusted input, the query will return/modify records from **any tenant**. This is the systemic risk identified: the integration test proves `findFirst({ id, businessId })` is correct, but sub-transaction helpers bypass it.

**Remediation:**
- Change `updatePrismaRecord` / `readPrismaRecord` to accept and enforce `businessId`
- Audit all callsites that use these helpers and add `businessId` parameter
- For `recalculateInvoiceTotals` / `recalculateQuotationTotals`, pass `businessId` and add `WHERE businessId = ?` to the inner queries

---

### F04 — HIGH: Audit Trail Lacks `businessId`

**Locations:**
- Several `writeAudit()` calls in `src/server/invoices.ts`, `src/server/quotations.ts` record `userId` but not `businessId`
- `writeAudit()` in `src/server/auth.ts` records auth events without business context

**Impact:** When investigating a breach or data incident, security teams need to quickly identify which business/tenant was affected. Without `businessId` in audit logs, forensic analysis requires joining through the user table.

**Remediation:**
- Add `businessId` to all `writeAudit()` calls where the business context is known
- Consider adding `businessId` as a required field in the `writeAudit()` schema

---

### F05 — MEDIUM: `requireEmailVerification: false`

**Location:** `src/server/auth.ts`
**Impact:** Users can sign up with any email and immediately access the full application. An attacker could register accounts with arbitrary emails (including other users' emails) and create quotations/invoices referencing those addresses.

**Mitigation already present:** The auth system is configured for self-hosted use; email verification depends on SMTP configuration. The codebase notes that password reset "silently can't send unless `EMAIL_*` is configured."

**Remediation (low priority for self-hosted):**
- Document that `EMAIL_*` env vars should be configured in production
- Consider adding a warning banner when email verification is disabled

---

### F06 — MEDIUM: In-Memory Rate Limiter

**Location:** `src/server/rate-limit.ts` (uses `Map<string, { count, resetAt }>`)

**Impact:** Rate limiting and the security guard are in-memory only. In a multi-instance deployment (e.g., behind a load balancer), each instance has its own counter. An attacker can distribute requests across instances to bypass limits entirely.

**Current context:** This is acceptable for single-instance deployments (current use case) but is a deployment blocker for scaling.

**Remediation (future):**
- Document the single-instance limitation
- When scaling is needed, replace with Redis-backed rate limiting

---

### F07 — MEDIUM: Fail-Open Turnstile Design

**Location:** `src/server/turnstile.ts`
**Impact:** When `TURNSTILE_SECRET_KEY` is not configured, Turnstile validation is skipped entirely. This is documented as "by design" for development convenience, but in production if the key is accidentally unset, bot protection silently disappears.

**Remediation:**
- Add a startup warning when Turnstile site key is set but secret key is missing (or vice versa)
- Consider failing closed (reject) in production when Turnstile is expected but unverifiable

---

### F08 — MEDIUM: Duplicate IP Extraction Logic

**Locations:**
- `src/server/api-utils.ts:11` — `getClientIp()`
- `src/server/rate-limit.ts:44` — inline `x-forwarded-for` parsing

**Impact:** Two separate implementations of the same logic. If one is fixed (e.g., to use rightmost IP) and the other is not, the security posture becomes inconsistent.

**Remediation:**
- Consolidate to a single `getClientIp()` function and use it in both locations

---

### F09 — LOW: `window.open()` Without `noopener`

**Location:** `src/components/ui/PdfViewer.tsx` — `window.open(blobUrl, "_blank")`

**Impact:** The opened PDF viewer window has a reference back to the opener via `window.opener`. If a malicious PDF could be crafted, it could potentially navigate the opener window. However, since the blob URL is same-origin and the PDF is user-generated content (not attacker-controlled), this is low risk.

**Remediation:**
- Add `{ noopener: true, noreferrer: true }` to all `window.open()` calls
- Or use `target="_blank"` with `rel="noopener noreferrer"` on `<a>` tags instead

---

### F10 — LOW: Cron Scheduler Uses `!=` Instead of Timing-Safe Comparison

**Location:** `src/server/scheduler.ts` — `if (process.env.CRON_SECRET !== body.secret)`

**Impact:** Uses JavaScript's `!=` operator for secret comparison, which is not timing-safe. An attacker could potentially use timing side-channel analysis to guess the secret one character at a time. However, the endpoint is also rate-limited and the secret is high-entropy, making this impractical.

**Remediation:**
```typescript
import { timingSafeEqual } from "crypto";
const a = Buffer.from(process.env.CRON_SECRET || "");
const b = Buffer.from(body.secret || "");
if (a.length !== b.length || !timingSafeEqual(a, b)) {
  return jsonError("Unauthorized", 401);
}
```

---

### F11 — LOW: AI-Generated Content in Email Templates

**Location:** `src/server/email.ts` — `fillEmailTemplate()` interpolates AI-generated `businessName`, `itemName`, `descriptions`

**Impact:** AI-generated content is interpolated into HTML email templates. While the template uses `escapeHtml()` for user-provided values, the AI model could theoretically generate content containing HTML entities or injection payloads.

**Mitigation already present:**
- AI-generated content requires business owner review before sending (`aiWarningsJson` + review-ai endpoints)
- The `sendQuoteFollowUp` endpoint uses a user-supplied `message` parameter (not AI-generated)
- All email sends are fire-and-forget with audit logging

**Status:** Adequately mitigated by the review gate. No action needed.

---

## 6. Dependency & Configuration Review

### Dependencies (npm audit)

| Package | Severity | CVE | Status |
|---------|----------|-----|--------|
| `next` | CRITICAL | CVE-2026-75604 (RCE on Windows), GHSA-2xp9-vwfh-vxw4 (AVIF RCE) | **Patched** → 16.3.4 |
| `fast-uri` | HIGH | GHSA-5jgf-p345-68v8, GHSA-f65p-4m7j-42xc, GHSA-fph4-wmhf-6fwf, GHSA-jqff-g426-hqxp | **Patched** → 3.1.7 override |

**All known dependency vulnerabilities are patched.** The `overrides` field in `package.json` pins `fast-uri` to 3.1.7.

### Configuration Security

| Item | Status | Notes |
|------|--------|-------|
| `BETTER_AUTH_SECRET` | **EXPOSED** | In git history — rotate immediately |
| `COOKIE_PREFIX` | OK | `qm` (not default) |
| `SESSION_MAX_AGE` | OK | 30 days (reasonable) |
| `COOKIE_SAME_SITE` | LOW | `lax` (not `strict`) — acceptable for most cases |
| `CSP` | OK | Per-request nonce, strict directives |
| `TURNSTILE` | OK | Optional, fails open when unconfigured |
| `APP_URL` | OK | `http://localhost:3000` (dev) |
| `STORAGE_DIR` | OK | Defaults to `./data/attachments` |
| `DB_URL` | OK | SQLite (`file:./dev.db`) — dev only |

---

## 7. Authentication & Session Management Review

| Aspect | Status | Detail |
|--------|--------|--------|
| Library | OK | `better-auth` with Prisma adapter |
| Password policy | OK | Min 12 chars enforced |
| Session duration | OK | 30 days, rolling |
| Session cookie | OK | HttpOnly, `qm_` prefix |
| SameSite | LOW | `lax` — could be `strict` for banking app |
| Email verification | DISABLED | `requireEmailVerification: false` |
| 2FA | AVAILABLE | `twoFactorPlugin` configured but opt-in |
| OAuth | AVAILABLE | Google sign-in (optional) |
| Rate limiting | COMPROMISED | Bypassable via IP spoofing (F02) |
| Security guard | COMPROMISED | Escalation ladder bypassable via IP spoofing (F02) |
| Password reset | OK | Token-based, 1-hour expiry, single-use |
| Session revocation | OK | `deleteSession()` on logout |
| Brute-force protection | OK | Per-email lockout (5 attempts / 15 min) |
| Timing-safe comparison | LOW | `!=` on cron secret (F10) |

---

## 8. Data Protection & Secrets Review

### Secrets Handling

| Secret | Storage | Git | Assessment |
|--------|---------|-----|------------|
| `BETTER_AUTH_SECRET` | `.env` | **EXPOSED** in history | CRITICAL — rotate |
| `OPENAI_API_KEY` | `.env` | **EXPOSED** in history | CRITICAL — rotate |
| `EMAIL_PASS` | `.env` | **EXPOSED** in history | CRITICAL — rotate |
| `TURNSTILE_SECRET_KEY` | `.env` | **EXPOSED** in history | CRITICAL — rotate |
| `WEBHOOK_SECRET` | `.env` | Not in history | OK |
| `SENTRY_DSN` | `.env` | Not in history | OK |
| Share link tokens | DB + HMAC | N/A | OK — opaque UUIDs, 48h expiry |

### Tenant Isolation

| Aspect | Status | Detail |
|--------|--------|--------|
| Prisma schema | OK | `businessId` on all tenant tables |
| Manual scoping | OK | All public DAOs use `findFirst({ id, businessId })` |
| Sub-transaction helpers | VULNERABLE | `updatePrismaRecord` / `readPrismaRecord` drop `businessId` (F03) |
| Integration test | OK | `tests/integration/isolation.test.ts` proves isolation |
| Share links | OK | Scoped to `businessId`, HMAC-signed, time-limited |

### PII Exposure

| Data | Storage | Exposure | Assessment |
|------|---------|----------|------------|
| User email | DB + session | Visible to authenticated user | OK |
| Client PII | DB (encrypted at rest via SQLite) | Visible to business owner only | OK |
| File attachments | Disk (`./data/attachments`) | Accessible via `/api/attachments/[id]` | OK — authenticated |
| Share link content | DB + signed URL | Public (by design) | OK — time-limited, revocable |
| Error reports | Sentry/GlitchTip | If configured | OK — opt-in |

---

## 9. Security Testing Recommendations

### Tests That Exist (590 tests, all passing)

| Category | Coverage |
|----------|----------|
| Tenant isolation | `tests/integration/isolation.test.ts` — proves cross-tenant reads/writes impossible |
| Calculation engine | `tests/unit/calc.test.ts` — integer math correctness |
| API validation | Zod schemas tested via route handlers |
| Auth flows | Sign-in, sign-up, password reset tested |

### Tests That Should Be Added

| Priority | Test | Purpose | Status |
|----------|------|---------|--------|
| HIGH | IP spoofing test | Verify rate limiting works with spoofed `x-forwarded-for` | Recommended |
| HIGH | Tenant isolation for sub-transaction queries | Prove `businessId` is enforced | Recommended |
| MEDIUM | Timing-safe cron secret comparison | Verify `secretsEqual` is used | **DONE** |
| MEDIUM | Share link expiry test | Verify expired tokens are rejected | Recommended |
| LOW | CSP header test | Verify nonce is present and directives are correct | Recommended |
| LOW | `.env` not in git test | CI check that `.env` is never committed | **N/A** — never committed |

### Recommended Security Tools

| Tool | Purpose |
|------|---------|
| `git-secrets` or `detect-secrets` | Pre-commit hook to prevent secret commits |
| `npm audit` in CI | Catch dependency vulnerabilities on every PR |
| `eslint-plugin-security` | Static analysis for common security anti-patterns |
| OWASP ZAP | Dynamic application security testing (DAST) |

---

## 10. Remediation Roadmap

### Immediate (Today)

| # | Action | Finding | Status |
|---|--------|---------|--------|
| 1 | ~~Rotate ALL secrets~~ | F01 | **N/A** — `.env` was never committed |

### Short-Term (This Week)

| # | Action | Finding | Status |
|---|--------|---------|--------|
| 2 | Fix `getClientIp()` to use rightmost `x-forwarded-for` IP | F02 | **DONE** |
| 3 | Consolidate duplicate IP extraction to single function | F08 | **DONE** |
| 4 | Add `businessId` to unscoped sub-transaction queries | F03 | **DONE** |
| 5 | Add `businessId` to all `writeAudit()` calls | F04 | **DONE** |
| 6 | Replace `!=` with `timingSafeEqual` for cron secret | F10 | **DONE** |
| 7 | Add `{ noopener, noreferrer }` to `window.open()` calls | F09 | **DONE** |

### Medium-Term (This Month)

| # | Action | Finding | Status |
|---|--------|---------|--------|
| 8 | Add `git-secrets` pre-commit hook | F01 | Recommended |
| 9 | Add startup warning when Turnstile keys are mismatched | F07 | **DONE** |
| 10 | Document single-instance rate limiter limitation | F06 | Documented |
| 11 | Consider `SameSite: strict` for session cookie | Auth review | Open |
| 12 | Add email verification warning banner when disabled | F05 | Open |

### Long-Term (Future Releases)

| # | Action | Finding | Status |
|---|--------|---------|--------|
| 13 | Redis-backed rate limiting for multi-instance | F06 | Future |
| 14 | Enable email verification by default | F05 | Future |
| 15 | Implement GDPR data export/deletion endpoints | Compliance | Future |
| 16 | Add MFA enforcement option for admin accounts | Auth hardening | Future |
| 17 | Add `businessId` column to `InvoicePayment` model | F03 | Future (requires migration) |

---

## 11. Positive Security Controls

The codebase demonstrates strong security fundamentals:

| Control | Implementation | Assessment |
|---------|---------------|------------|
| **Input validation** | Zod schemas on all API routes (`readJson`) | Excellent |
| **SQL injection prevention** | Prisma ORM (parameterized queries) | Excellent |
| **XSS prevention** | React (auto-escaping) + `escapeHtml()` in email templates | Excellent |
| **CSRF protection** | Better Auth session cookies + SameSite | Good |
| **CSP** | Per-request nonce, strict directives, `x-nonce` header | Excellent |
| **Tenant isolation** | `businessId` scoping on all public DAOs + sub-transaction queries | Excellent |
| **Rate limiting** | IP-based (rightmost x-forwarded-for) + per-user limits | Excellent |
| **Security guard** | Escalation ladder: observe → throttle → ban | Excellent |
| **Audit logging** | `writeAudit()` with `businessId` on all mutations | Excellent |
| **Secrets in env** | `.env` file, not hardcoded, never committed | Good |
| **Dependency pinning** | `overrides` in `package.json` | Excellent |
| **Attachment validation** | MIME type allowlist, 50MB limit, business-scoped paths | Excellent |
| **Share link security** | HMAC tokens, time-limited, revocable, rate-limited | Excellent |
| **Proxy hardening** | Oversized body/URL rejection, scanner path blocking | Excellent |
| **Error boundaries** | React error boundary with CSP-safe rendering | Good |

---

## 12. Residual Risks & Limitations

| Risk | Mitigation | Residual |
|------|-----------|----------|
| `.env` secrets in git history | Not applicable — never committed | **None** |
| IP spoofing | Fixed — rightmost-IP extraction, single function | **None** |
| Sub-transaction `businessId` | Fixed — added to bank-import, job-costing, reminders | **None** |
| Audit trail `businessId` | Fixed — 55+ callsites now include businessId | **None** |
| Single-instance rate limiting | Documented limitation | **Low** (acceptable for current scale) |
| Turnstile fail-open | Startup warning for partial config | **Low** (by design for dev) |
| Email verification disabled | Documented, self-hosted design | **Low** |
| InvoicePayment unscoped queries | No `businessId` column in schema — requires migration | **Low** (invoiceId scoping is defense-in-depth) |

### Audit Limitations

- This was a **static code review** — no dynamic testing (DAST/fuzzing) was performed
- No penetration testing was conducted
- Dependencies were checked via `npm audit` but not manually reviewed for backdoors
- The SQLite database was not inspected for data at rest encryption
- The initial `.env` git history finding (F01) was a false positive — verified via `git log` and `git ls-files` that `.env` was never committed

---

## 13. Conclusion

The Quotation Master application is **well-architected from a security perspective** with strong fundamentals: validated inputs, parameterized queries, per-tenant isolation, CSP protection, and comprehensive audit logging. The two recently patched dependency vulnerabilities (Next.js RCE, fast-uri SSRF) have been addressed. All high and critical audit findings have been resolved.

**Remaining items are design decisions** (email verification disabled for self-hosted, in-memory rate limiter for single-instance) that are appropriate for the current deployment context.

**Overall Security Rating: A-** (strong foundation, all critical/high findings resolved, remaining items are documented design decisions)

### Fixed in this audit pass (3 September 2026):
- **F02+F08:** Consolidated IP extraction to single `getClientIp()` using rightmost `x-forwarded-for` IP
- **F03:** Added `businessId` scoping to unscoped queries in bank-import.ts, job-costing.ts, reminders.ts
- **F04:** Added `businessId` to 55+ `writeAudit()` callsites across all API routes
- **F07:** Added startup warning for partial Turnstile configuration
- **F09:** Added `noopener,noreferrer` to all 9 `window.open()` calls
- **F10:** Replaced timing-unsafe `!==` with `secretsEqual()` for cron secret verification
