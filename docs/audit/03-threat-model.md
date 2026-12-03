# Section 3 — Threat Model (QuotetoTax)

> Per `docs/Master Security Audit.md` §3. Built on the §2 trust-boundary map (TB-1…TB-11). Prioritised by **realistic exploitability × business impact** for this deployment: a UK trades SaaS on self-hosted VPS+Neon holding client PII, quotations, invoices, VAT/CIS/self-assessment financial data, and (via Stripe Connect) payment state. Analysis only — no testing performed.

## 1. Deployment context that shapes the threat model

- **Production:** single app instance, Neon Postgres (no RLS), origin `https://quotetotax.com`. No staging/preview environments exist — production *is* the only shared environment. Intrusive testing therefore defaults to local/isolated (safety gate).
- **Tenancy:** organisations → one business profile + team members (owner/admin/member roles + custom team permissions). Second tenant axis: **external clients** via portal and share links.
- **Single-operator assumption** in `SECURITY.md`, but the code fully supports teams — the model treats *malicious low-privilege team member* as in-scope.
- **Assets of note:** quotation/invoice/credit-note money data (integer pence), client PII, self-assessment tax data, bank imports, OAuth tokens (Xero/QuickBooks/FreeAgent, AES-encrypted at rest — `src/server/oauth.ts:26-28`), API keys, `BETTER_AUTH_SECRET`/`WEBHOOK_SECRET`/`CRON_SECRET`/Stripe keys (env-only).

## 2. Threat actors — applicability

| Actor (spec list) | Applicable? | Realistic entry points | Notes |
|---|---|---|---|
| Unauthenticated internet attacker | **Yes — primary** | `/auth/*`, `/portal/auth/request-link`, `/api/*` public/webhook/cron, `/s/[token]`, scanner traffic at TB-1 | Turnstile + guard + rate limits are optional/in-memory — see controls per boundary |
| Authenticated low-privilege user (`member` role) | **Yes** | App API with own session; RBAC limits deletes/settings; `authorizeOrg()` + custom permissions | Highest-value *in-tenant* abuser |
| Malicious customer/user in multi-tenant env | **Yes** | Another org's owner/admin/member; also **portal client** of *their* tenant | Cross-tenant read = top business impact |
| Compromised user account | **Yes** | Phished password + unverified MFA state; session cookie theft | **Mandatory TOTP MFA** (enforced in every guard, no disable, no grace) + FIDO2/passkeys with user verification; backup codes + operator reset (`auth:reset-mfa`) — remediated 2026-12-02 |
| Malicious administrator | **Yes (org admin)** | Team mgmt, API keys, webhooks, settings read | No platform-level admin exists |
| Insider threat | Yes | Legitimate credentials + exports (`/api/export/*`, privacy export) | Audit trail (`AuditEvent`) is the detective control |
| Compromised third-party integration | Yes | Xero/QuickBooks/FreeAgent OAuth tokens; Resend/SMTP; Stripe | OAuth tokens AES-encrypted; outbound calls use stored tokens (`import/*`) |
| Leaked API key / session token | **Yes** | `qm_live_*` keys (shown once), `qtt_*` cookies, portal sessions | Keys SHA-256 at rest; no key-scoped IP allowlisting |
| Malicious uploaded document/file | Yes | Receipt images, certificate uploads, CSV imports (clients, bank) | Magic-byte sniff + 10 MB on certificates; CSV = formula-injection surface (§10) |
| Attacker controlling user-supplied content | Yes | Client names, line-item text, notes rendered in emails/PDFs/share pages | React auto-escape; email HTML escaped once at `textToHtml`; PDF via react-pdf |
| Prompt-injection attacker (AI) | Yes | `instructions` (≤2000 ch) + document fields into `/api/ai` | No tool-calling; output Zod-validated; **but output becomes quote/invoice content** after owner review |
| Supply-chain compromise | Yes | npm deps, install scripts (`allowScripts` allowlist), Dependabot/gitleaks CI | `npm audit` gate high+ in CI; overrides pin `fast-uri` |
| Compromised CI/CD credentials | Yes | GitHub Actions `secrets.DATABASE_URL`; host deploy; GitHub token | See §21 — CI has DB secret; permissions `contents: read` on security workflow |
| Exposed dev/staging environment | Low | Dev machine `.env`/`.env.local`, LAN dev server on `0.0.0.0` | Dev-only; same Neon DB may be shared with prod (open question §21) |

## 3. Trust-boundary analysis

Format per boundary: **assets · actors · entry points · assumptions · controls · likely attack paths · impact if controls fail.**

### TB-1 — Internet → Edge proxy (`src/proxy.ts`)
- **Assets:** app availability, origin compute, log integrity.
- **Actors:** unauthenticated scanners, volumetric attackers.
- **Entry:** any HTTP path; oversized URLs/bodies; scanner-bait paths.
- **Assumptions:** the edge absorbs network-level floods; single instance is adequate.
- **Controls:** path/body size caps (414/413), control-char + `SCANNER_PATTERN` rejection (400), `x-request-id` with UUID validation (anti log-poisoning), no echo of request data in rejects.
- **Attack paths:** application-layer DoS below proxy caps (many cheap POSTs); bypass via chunked bodies (cap deferred to handlers — stated in code); log volume flooding with valid UUIDs.
- **Impact of failure:** downtime (single instance), noisy logs. *No data access at this boundary.*

### TB-2 — Browser → Page guards (`requireUser` / `requireOrgPage`)
- **Assets:** all app pages (tenant data rendered server-side).
- **Actors:** unauthenticated attacker with stolen/fored `qtt_*` cookie; unverified-email user; user who has not completed the mandatory second factor.
- **Entry:** any `protectedPrefixes` page (`proxy.ts:5`).
- **Assumptions:** proxy cookie check is *presence only* (`proxy.ts:61-67`) - real security is DB session validation here.
- **Controls:** `getSession()` against DB, idle timeout (`SESSION_IDLE_TIMEOUT`, default 2 h) + absolute lifetime (`SESSION_MAX_AGE`, default 12 h, no sliding refresh), `assertEmailVerifiedPage`, `assertMfaVerifiedPage` (mandatory TOTP/passkey — redirect to `/auth/two-factor` or `/auth/setup-2fa`; no grace period), org membership + business resolution.
- **Attack paths:** forged cookie → must pass Better Auth signature/DB lookup; stale session after password reset (mitigated: `revokeSessionsOnPasswordReset: true`, `auth.ts:166`); idle timeout enforced centrally in `getSession()` — both page guards and API guards (`requireOrg`, `/api/events`) route through it.
- **Impact of failure:** full tenant UI exposure.

### TB-3 — Browser → App API (`requireOrg` → `authorizeOrg` → DAO)
- **Assets:** **the crown jewels** — every tenant record; money data; audit trail.
- **Actors:** unauthenticated callers, cross-tenant user, low-privilege member, stolen session.
- **Entry:** ~218 API route files.
- **Assumptions:** every handler calls `requireOrg()`; every read/write constrains `businessId` from `OrgContext` (never from client payload); no RLS behind this (§2 note 2).
- **Controls:** session + emailVerified + mandatory MFA in `requireOrg` (`org.ts`); membership check (`org.ts:102-105`); role matrix + custom `TeamMemberPermission` via `authorizeOrg`; DAO `findFirst({ id, businessId })` → 404 convention; isolation integration suite; mass-assignment whitelist `splitPatch`; Zod on mutations; 2 MB body cap; in-memory rate limits on hot routes; `AuditEvent` writes.
- **Likely attack paths (priority order):**
  1. **IDOR** — swap `[id]` where a handler forgets `businessId` (regression risk; suite is the guard).
  2. **Missing `requireOrg`/`authorizeOrg` on a new or obscure route** — grep in §9 will enumerate exceptions (known: `/api/events` lightweight guard — see TB-3b).
  3. **Privilege escalation** — `member` crafting payloads with `role`/`ownerId` fields (mass-assignment guard must hold); custom-permission logic in `authorizeOrg` reviewed in §6.
  4. **Stolen session** — cookie theft via XSS (CSP constrains) or device malware → full org access until idle timeout/password reset.
- **Impact of failure:** **critical** — cross-tenant or full-tenant data disclosure/modification, fraudulent invoices, tax-data exposure.

### TB-3b — `/api/events` SSE lightweight guard
- **Assets:** real-time event stream scoped to a business.
- **Evidence:** skips `requireOrg` (and thus custom permissions, active-org check) - session + mandatory-MFA check + `business.ownerId` lookup only (`events/route.ts`). *(Remediated 2026-12-02: the stream now asserts `sessionHasMfa` and revalidates per heartbeat.)*
- **Attack paths:** team member who is *not* the owner gets 404 (functional gap, not a leak); owner with stale org context still streams; confirm events never include other tenants' payloads (verify §6/§9).
- **Impact if wrong:** potential event cross-talk or authz bypass on stream data. *Classify in §6.*

### TB-4 — Public surfaces
- **Assets:** auth integrity, document confidentiality, service availability.
- **Actors:** credential-stuffing bots, magic-link harvesters, share-link guessers, scanners.
- **Entry points & controls:**

| Surface | Controls (evidence) | Residual attack paths |
|---|---|---|
| `/auth/*` sign-in/up/reset | Turnstile (4 paths, fail-closed), guard ladder, per email+IP 5/15 min, password policy 12+ & 3/4 classes, `requireEmailVerification`, anti-enumeration 200s + `onExistingUserSignUp`, reset token 1 h & `revokeSessionsOnPasswordReset`, generic error copy | Turnstile optional (unset = open); in-memory limits reset on redeploy; stuffing against many accounts (IP-rotation) limited only by guard/heuristics; **reset-link interception via email compromise** |
| `/portal/auth/request-link` | Turnstile + IP 5/15 min + `auth.challenge_failed` audit; magic token **192-bit, 15 min, single-use** (`client-auth.ts:25,37`); portal session 30 days | Email inbox compromise = 30-day portal session; rate limit in-memory |
| `/s/[token]` share pages incl. **accept/sign/decline quote** | **192-bit token, 30-day TTL, revocable** (`shares-core.ts:12-15,95`); token = capability (confidentiality *and* state-changing acceptance/signature) | Token leakage (email forward, referrer header, shoulder-surf, logs) → **document disclosure + quote acceptance/forged signature**; no per-view rate limit noted — verify §16 |
| `/api/health`, `/api/v1/health` | Unauthenticated by design; `/api/health` no DB ping | Info-only |
| `/api/webhooks/*` (outbound config) | `requireOrg` — not actually public | — |
| Inbound webhooks + cron | See TB-5 | — |

### TB-5 — Inbound integrations → app (webhooks/cron)
- **Assets:** Stripe payment state, email-delivery status rows, reminder sweep side effects (emails to customers).
- **Actors:** internet attacker forging events; compromised provider; misconfigured secret.
- **Entry:** `/api/stripe/webhook`, `/api/email/webhook`, `/api/email/webhook/resend`, `/api/cron/sweep`.
- **Controls:** Stripe `constructEvent` on raw body with signing secret (`stripe/webhooks.ts:35-51`); email webhooks `secretsEqual` (`timingSafeEqual`, `email-webhook.ts:52-60`), fail-closed if `WEBHOOK_SECRET` unset (`email/webhook:29` via handleEmailWebhook / resend `authorized()` returns false); cron `CRON_SECRET` constant-time, 503 if unset; rate limits before DB work (20/min, 60/min).
- **Attack paths:** (a) **generic `/api/email/webhook` carries `secret` in JSON body** — secret may leak into logs/error payloads elsewhere (§13 verify); (b) Stripe `businessId` **query-param** selects which signing secret verifies the event — confirm an attacker cannot point a *valid* secret of tenant A at tenant B's logic (§14); (c) cron brute force — 401 with no guard ladder, secret strength dependent; (d) replay of signed Stripe events (Stripe timestamps tolerated by SDK — verify tolerance window).
- **Impact of failure:** fraudulent paid/overdue state, manipulated email records, mass spam of reminder emails (reputation + customer harm).

### TB-6 — App → Neon Postgres (no RLS)
- **Assets:** entire data model.
- **Actors:** any code path bug; compromised app instance; SQL injection (Prisma parameterised — low likelihood).
- **Controls:** Prisma ORM only; single DB owner role (Neon); DAO `businessId` discipline; migration deploy at boot (`the old host start file`); backups (`db:backup` → Neon 7-day).
- **Attack paths:** any §TB-3 authz miss = direct data read; **no defense-in-depth at DB layer**; insider with `DATABASE_URL` reads all tenants.
- **Impact of failure:** catastrophic, undetectable-at-DB cross-tenant access. *(RLS already logged as deferred gap 1 in SECURITY.md.)*

### TB-7 — App → Local filesystem storage
- **Assets:** quotation attachments, (cert images live in DB?), `STORAGE_DIR` contents.
- **Controls:** `assertSafePath` resolve-and-prefix check (`storage.ts:23-29`), filename sanitiser, random 24-hex storage names, per-`businessId/quoteId` directories.
- **Attack paths:** traversal via crafted `storagePath` **if any route accepts a client-supplied path** (must verify download routes take DB-stored paths only — §12); symlink attacks on the volume (low, host ephemeral FS).
- **Impact:** cross-tenant file read or file overwrite.

### TB-8 — Share/portal capability tokens (parallel identity rails)
- **Assets:** document confidentiality; quote-acceptance integrity; client portal scope.
- **Actors:** anyone holding a token; malicious portal client probing IDs.
- **Controls:** 192-bit tokens; TTLs (share 30 d, magic link 15 min single-use, portal session 30 d); revocation (`revokedAt`); portal routes scoped `clientId + businessId` (`portal-auth.ts:17-22`); Turnstile on portal request-link.
- **Attack paths:** share-token leakage (above); **portal IDOR** — swap invoice/quote IDs in `/api/portal/*` (isolation must come from `PortalContext`, verify §6/§7); portal session fixation/theft (cookie flags — verify §11); magic-link email interception.
- **Impact:** client-facing data exposure, unauthorised quote acceptance.

### TB-9 — Machine API (`/api/v1/*`)
- **Assets:** quotations/invoices/clients read (and any write scopes).
- **Controls:** `Bearer qm_live_*`, SHA-256 at rest, expiry + revoke checks (`api-keys.ts:98-118`), scope enforcement (`requireScope`, `*` wildcard), `hasScope` business-level check, creation/revoke audited.
- **Attack paths:** key leakage (browser devtools at creation moment, logs, CI); **no IP binding, no per-request rate limit noted** — brute force infeasible (256-bit) but *volume abuse* after leak is unconstrained until revoke; wildcard `*` scope over-grant; `hasScope` checks *any* active key's scopes, not the presented key (business-level — verify §6 whether presenting key A can exercise scopes held only by key B: `authenticateApiKey` returns **that key's** scopes, but some routes may call `hasScope(businessId,…)` instead — **flag for §9**).
- **Impact:** programmatic tenant data access; leak duration = blast radius.

### TB-10 — App → Outbound webhooks (SSRF) and third-party APIs
- **Assets:** internal network metadata (cloud IMDS), third-party accounts, AI provider privacy.
- **Controls:** webhook URL validation at create/update: HTTPS-only + private/internal IP block (`webhooks.ts:124-146`); HMAC-SHA256 signing (`webhooks.ts:252`); AI fetch only to configured `baseUrl`s (`ai/provider.ts:112`), no arbitrary URL fetch, no tools; AI privacy mode forces offline (`ai/route.ts:51-54`); Turnstile/Resend/Twilio/Stripe to fixed vendor URLs.
- **Attack paths:** **DNS rebinding / DNS change after webhook creation** — validation runs at *create* time; `deliverWebhook` `fetch(url)` may re-resolve later (verify §13 whether delivery re-checks IP); AI base URL is env-controlled (not user-controlled) — SSRF via AI unlikely; postcode `fetch` to fixed APIs.
- **Impact:** SSRF to the host internals/metadata service if delivery-time check missing.

### TB-11 — AI trust boundary
- **Assets:** quote/invoice content integrity, prompt confidentiality, API spend, tenant data sent to provider.
- **Actors:** authenticated org member (incl. `member` role with quotation perms), attacker who can write document fields (e.g. malicious client name flowing into AI brief).
- **Controls:** `requireOrg` + `authorizeOrg` + rate limit 30/min + guard `ai-spike` signal + single-flight 409; input truncation/sanitise (`sanitiseBrief`, `truncateInputValue`); output `AI_SCHEMAS` Zod validation; no tool calling; owner-review gate before AI items count/send; offline fallback; spend capped per request (`max_tokens`) but no per-tenant monthly quota.
- **Attack paths:** prompt injection via stored client/line-item text influencing generated content (impact limited by validation + human review, but **indirect injection into PDFs/emails to other parties** is plausible); data exfil *to the AI provider* of whatever the brief contains (expected behaviour — privacy mode is the switch); cost abuse by rogue team member (guard + 30/min helps, no hard quota); system-prompt disclosure via crafted instructions (low impact — prompt not highly secret).
- **Impact:** corrupted financial documents (caught at review), unwanted data egress to LLM provider, monetary loss on API spend.

### TB-12 — CI/CD, host and supply chain
- **Assets:** GitHub token, `DATABASE_URL` secret, host deploy, npm integrity.
- **Controls:** gitleaks + `npm audit --audit-level=high --omit=dev` on push/PR; Dependabot weekly; `permissions: contents: read` (security workflow); `allowScripts` install-script allowlist; no Docker (host-managed runtime); branch `main` deploy via host GitHub integration (verify branch protection §21).
- **Attack paths:** PR-based workflow injection (workflows run on `pull_request` — confirm no `pull_request_target` + no secret use on fork PRs — CI test job *does* use `secrets.DATABASE_URL` on PRs: **fork PRs don't get secrets by default**, but collaborator branches do); compromised maintainer pushes to `main` → auto-deploy; npm account compromise passing audit (known CVE lag).
- **Impact:** full prod compromise, DB exfil.

### TB-13 — Email/SMS delivery channels
- **Assets:** reset/verification/magic-link/invitation tokens in transit and at rest in inbox.
- **Attack paths:** inbox compromise (→ password reset takeover of app account, or magic link → 30-day portal session); SMTP credential leak; Resend API key leak; token in `EmailRecord`? (verify bodies aren't storing raw tokens — §22); email HTML injection into content (escaped once at transport).
- **Impact:** account takeover; document disclosure via portal/share links sent by email.

## 4. Prioritised threat register (realistic ranking)

| # | Threat | Primary TB | Likelihood | Impact | Priority |
|---|---|---|---|---|---|
| T1 | **IDOR / missing `businessId` constraint** on an app API route → cross-tenant read/write | TB-3/TB-6 | Medium (218 routes; suite mitigates) | Critical (all tenant financial + PII) | **P0 — test in §6/§7/§9** |
| T2 | **Credential stuffing / account takeover** of app accounts (Turnstile optional, in-memory limits) | TB-4 | Medium-High (UK SMB targets, bots) | Critical (tenant takeover) | **P0 — §5** |
| T3 | **Share-link or magic-link token leakage** → document disclosure + quote acceptance | TB-4/TB-8 | Medium (email-borne tokens) | High (financial docs, contract acceptance) | **P0 — §5/§16** |
| T4 | **Forged/replayed inbound webhook** (email secret-in-body, Stripe query-param secret selection, cron) | TB-5 | Low-Medium | High (payment state, spam) | **P0 — §13/§14** |
| T5 | **Stolen session cookie / API key** → durable tenant access | TB-3/TB-9 | Medium | High | **P1 — §5/§9** |
| T6 | **SSRF via outbound webhook delivery** (create-time-only URL validation) | TB-10 | Low-Medium | High (cloud metadata/internals) | **P1 — §13** |
| T7 | **RBAC/privilege escalation** (`member` → admin/owner powers; custom permission logic) | TB-3 | Low-Medium | High | **P1 — §6** |
| T8 | **Portal IDOR** (client A reads client B invoices) | TB-8 | Low-Medium (must verify scoping) | High (client PII/financial) | **P1 — §6/§7** |
| T9 | **SSE `/api/events` authz gap** (skips org/2FA/custom perms) | TB-3b | Unknown → verify | Medium (event data) | **P1 — §6** |
| T10 | **Prompt injection → corrupted/exfiltrated document content** | TB-11 | Medium | Medium (human review gate) | **P2 — §15** |
| T11 | **CSV/formula injection & malicious file content** (clients import, bank imports, receipts) | TB-4/TB-7 | Medium | Medium | **P2 — §10/§12** |
| T12 | **AI/API cost abuse** by rogue member or scripted calls | TB-11 | Medium | Medium (financial) | **P2 — §15/§16** |
| T13 | **CI secret exposure / hostile PR pipeline abuse** | TB-12 | Low | Critical if hit | **P1 — §21** |
| T14 | **npm supply-chain compromise** passing current gates | TB-12 | Low | Critical | **P2 — §18** |
| T15 | **Insider with DB access** (no RLS, no per-tenant DB keys) | TB-6 | Low (small team) | Critical | **P3 — residual, documented** |
| T16 | **Application-layer DoS** (single instance; in-memory limits reset on deploy) | TB-1 | Medium | Medium (availability) | **P3 — §20** |
| T17 | **Email inbox takeover** → password-reset / magic-link account theft | TB-13 | Medium (depends on user email security) | High | **P3 — residual; 2FA mitigates app side** |

## 5. Threats *deprioritised* (with reason)

- **SQL injection:** Prisma parameterised everywhere; no raw SQL in recon (still grep-verify §10).
- **Classic stored XSS:** React escaping + CSP nonce strict-dynamic + single-escape email path (live-verified `c4b3f98`); `dangerouslySetInnerHTML` absent (grep §11).
- **Payment amount tampering (client-side):** Stripe checkout created server-side with server-side price (`stripe/checkout.ts`) — verify §14, but architecture is correct-shape.
- **Platform admin takeover:** no platform admin surface exists.
- **Mobile/physical device attacks:** out of scope for app audit.

---
*Section 3 complete. Next: §4 Secrets & Sensitive Configuration Audit (first item: classify git-tracked `cookie.txt` without printing contents).*
