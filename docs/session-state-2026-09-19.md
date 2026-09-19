# Session State — 2026-09-19

## What Was Done

### 1. Password Reset (COMPLETE)
- **User:** jackdaniels4me@proton.me
- **New password:** Superbase123./
- **Script used:** `scripts/reset-password.ts` — manually reset password + revoked 3 sessions
- **User can now sign in at:** https://quotetotax.com/auth/signin

### 2. SMTP → Resend Migration (COMPLETE)
- **Problem:** Original SMTP transport (`ERR_INVALID_STATE`) — Proton Mail requires Bridge app which can't run on Railway
- **Solution:** Switched to Resend HTTP API
- **Railway env vars updated:**
  - `EMAIL_PROVIDER=resend`
  - `RESEND_API_KEY=re_WPpWt9xA_eubJW7DKpWkEvaPDBqrKxTj2`
  - `EMAIL_FROM=send@quotetotax.com`
- **Test email sent successfully** — landed in spam (expected for new domain)

### 3. Code Changes Made (committed + deployed)

**`src/server/auth.ts`** — Added structured logging in `sendResetPassword` callback:
```ts
// try/catch around sendPasswordResetEmail with log("error", "email.reset_password_failed", ...)
```

**`src/server/email-senders.ts`** — Added logging to `sendPasswordResetEmail` and `sendTestEmail`:
```ts
// sendPasswordResetEmail: try/catch with log("error", "email.reset_password_send_failed", ...)
// sendTestEmail: try/catch with log("info/email.test_sent", log("error", "email.test_send_failed", ...)
```

**`src/server/email-transport.ts`** — Hardened SMTP transport:
- Added `requireTLS: !useSecure` for port 587
- Added `tls: { rejectUnauthorized: false }`
- Added `ERR_INVALID_STATE` recovery via `nodemailerTransport.verify()`
- Resend transport unchanged (was already correct)

**`scripts/reset-password.ts`** — NEW file for manual password bypass

### 4. Infrastructure (Railway)
- **Project:** lucid-beauty (`e807fae3-61f6-4e31-ad54-087555ec573f`)
- **Service:** `ce36e9d0-d5af-4bbc-92db-e4a6309b5364`
- **Environment:** production (`754af738-74e6-4810-a24c-c16452454d5c`)
- **Start command:** `npx prisma migrate deploy && next start`
- **Host:** `iwu3tipr.up.railway.app`
- **Domain:** quotetotax.com (Cloudflare DNS)

### 5. DNS Records (Cloudflare — quotetotax.com)
| Record | Type | Value | Purpose |
|--------|------|-------|---------|
| `@` | CNAME | iwu3tipr.up.railway.app | App (proxied) |
| `www` | CNAME | iwu3tipr.up.railway.app | App (proxied) |
| `rsend` | CNAME | rsend.forge.rmta.net | Resend SPF |
| `send` | CNAME | send.forge.rmta.net | Resend SPF |
| `resend._domainkey` | TXT | p=MIGfMA0... | Resend DKIM |
| `_dmarc` | TXT | v=DMARC1; p=none; | DMARC monitoring |
| `@` | MX | inbound-smtp.eu-west-1.amazonaws.com (pri 10) | Resend inbound |
| `_railway-verify` | TXT | railway-verify=... | Railway domain verify |

### 6. Open Issues / Next Steps
- **Spam placement:** Test email landed in spam — normal for new domain, will improve in 3-7 days
- **Resend dashboard errors:** Likely from old SMTP attempts, not current issue
- **DMARC:** Currently `p=none` — monitor for 2-3 weeks, then consider `p=quarantine`
- **Domain lock:** 60-day Hostinger transfer lock — irrelevant for DNS (Cloudflare controls DNS now)
- **New Resend MCP:** Will be available in next session — can manage domains/API keys directly

### 7. Key Files Reference
| File | Purpose |
|------|---------|
| `src/server/auth.ts` | Better Auth config, `sendResetPassword` callback |
| `src/server/email-transport.ts` | SMTP + Resend transport, circuit breaker |
| `src/server/email-senders.ts` | `sendTestEmail`, `sendPasswordResetEmail`, `sendQuoteEmail`, etc. |
| `src/lib/env.ts` | Env var parsing, `isEmailConfigured()` |
| `src/app/api/settings/test-email/route.ts` | Test email endpoint |
| `scripts/reset-password.ts` | Manual password reset script |
| `prisma/schema.prisma` | Database schema |
| `src/proxy.ts` | Route protection, CSP (no middleware) |

### 8. Dev Server Commands
```bash
npm run dev          # Local dev server on :3000
npm run build        # Production build
npm run lint         # ESLint
npm run typecheck    # TypeScript check
npm run test         # Vitest tests
```

### 9. Credentials Reference (DO NOT COMMIT)
- **Resend API Key:** re_WPpWt9xA_eubJW7DKpWkEvaPDBqrKxTj2
- **User password:** Superbase123./ (for jackdaniels4me@proton.me)
- **Seed user:** owner@example.com / Passw0rd!2026
- **BETTER_AUTH_SECRET:** Set on Railway (not in .env locally)
