# Vendor Risk Register

Third-party risk management for QuotetoTax (SOC 2 **CC9.1**). Every service
that can read our data, our customers' data, or our credentials appears here.

- **Status:** register drafted 2026-11-21 from repo + `docs/cyber-essentials-readiness.md` §2 inventory — **assurance collection not started**
- **Owner:** the operator (single-operator model, see `SECURITY.md`)
- **Review cadence:** annually, plus on any new vendor or material change
- **Related:** `docs/cyber-essentials-readiness.md` (org-level MFA/config), `docs/escalation-matrix.md` (who to call), `docs/disaster-recovery.md` (what to restore)

> Fields marked **TBD** are genuinely unknown from the repo — they are the
> open questions to answer during the first review, not placeholders to delete.

## Risk tiers

| Tier | Meaning | Review |
|---|---|---|
| **Critical** | Can take over accounts, move money, or holds customer data | Annual + on change; assurance evidence required |
| **High** | Holds business data or sits on the supply chain | Annual |
| **Medium** | Operational dependency, limited data | Annual |
| **Low** | No meaningful data access | Annual, light touch |

## The register

| # | Vendor | Service | Data it can access | MFA | DPA | Independent assurance | Risk | Reviewed |
|---|---|---|---|---|---|---|---|---|
| 1 | Stripe | Payments, Stripe Connect platform | Customer names, emails, amounts, connected-account onboarding data. **Card data never touches us** (hosted fields / Stripe-owned) | ✅ mandatory | TBD — Stripe standard DPA | SOC 2 Type II (public) | **Critical** | 2026-11-21 |
| 2 | Email provider (`EMAIL_PROVIDER`: SMTP or Resend) | Transactional mail: password reset, send panels, webhooks | Password-reset links = **account takeover path**; quotation/invoice contents | TBD | TBD | Resend: SOC 2 status TBD | **Critical** | 2026-11-21 |
| 3 | GitHub | Source control + Actions CI/CD history | Source code, tests, CI logs (may contain fixture data) | ✅ enforced org-wide | GitHub DPA (standard terms) | SOC 2 Type II (public) | **Critical** | 2026-11-21 |
| 4 | Xero / QuickBooks / FreeAgent | Accounting import connectors (OAuth) | Imported financial records; we store OAuth tokens encrypted (AES-256-GCM) | TBD | TBD | TBD | **High** | 2026-11-21 |
| 5 | GlitchTip (`app.glitchtip.com`) | Error tracking (Sentry-compatible DSN) | Error messages, stack traces, request context — **may contain PII from failed requests** | TBD | TBD | Free tier; assurance N/A → substitute: privacy mode + redaction | **High** | 2026-11-21 |
| 6 | HetrixTools | Uptime monitoring (2 × 1-min monitors) | Probe responses from `/api/health`, `/api/v1/health` (no customer data) | TBD | N/A (no customer data) | N/A | **Medium** | 2026-11-21 |
| 7 | Google (`GOOGLE_CLIENT_ID`, optional) | Sign-in with Google OAuth | Google profile basics for the signing-in user | ✅ on our side | Google DPA (standard) | SOC 2 (public) | **Medium** | 2026-11-21 |
| 8 | Cloudflare (Turnstile, optional) | Bot challenge on sign-in/sign-up/reset | Challenge tokens; IP-derived signals | TBD | Cloudflare DPA (standard) | SOC 2 (public) | **Medium** | 2026-11-21 |
| 9 | AI provider (`AI_PROVIDERS` / `OPENAI_*` / `OLLAMA_*`) | Quotation text generation | **Prompt contents leave the machine** unless privacy mode forces the offline path | Provider-side | TBD | TBD | **High** | 2026-11-21 |
| 10 | Domain registrar + DNS | Domain + DNS for the app | Zone data; DNS is the auth-trust boundary for `APP_URL` | TBD | N/A | N/A | **High** | 2026-11-21 |
| 11 | Backup off-host destination (`BACKUP_OFFHOST_TARGET`) | Second copy of `backups/` | **Full database dumps + attachment zips** — the most sensitive artefact we hold | N/A | N/A | N/A | **Critical** | 2026-11-21 |
| 12 | Production VPS host (not commissioned) | Compute + Coolify panel + Postgres volume | Everything, once live | TBD | TBD | TBD | **Critical** *(pending)* | — |
| 13 | Business email account | Mail, cert correspondence, password resets | Full mailbox | ✅ required | N/A | N/A | **High** | 2026-11-21 |
| 14 | Business social accounts (e.g. LinkedIn) | Marketing | Public profile only | TBD | N/A | N/A | **Low** | 2026-11-21 |
| 15 | Local PostgreSQL 17 / Ollama (in-house) | Not a vendor — recorded for inventory completeness | Full DB / local model | Device login | N/A | N/A | n/a | 2026-11-21 |

**Not vendors (self-hosted, our responsibility):** Coolify, the app itself,
local Ollama, `ops/` agent fleet. Their patching obligations live in the
Cyber Essentials pack (14-day rule), not here.

## How to review a vendor

For every **Critical** and **High** row, collect and file:

1. **MFA** — enabled on the owner/admin account? (Cyber Essentials auto-fails otherwise)
2. **Data classification** — exactly which fields we send, and whether they
   include customer PII (see the "Data it can access" column).
3. **DPA** — executed where the vendor processes UK/EU personal data.
4. **Independent assurance** — current SOC 2 Type II / ISO 27001 report, or a
   documented reason it is not applicable (e.g. no customer data).
5. **Sub-processors** — does the vendor itself pass data downstream?
6. **Offboarding** — how to revoke keys/tokens and export data on exit.
7. **Breach notification** — the vendor's stated notification window.

Record the outcome in the row's `Reviewed` column and file evidence outside
the repo (the repo must never contain vendor documents or keys).

## Open actions

| # | Action | Status |
|---|---|---|
| V1 | Request SOC 2 Type II reports from Stripe and Resend (security contact forms) | ⏳ Not started |
| V2 | Request DPA / sub-processor list from Stripe, Resend, GlitchTip, HetrixTools | ⏳ Not started |
| V3 | Confirm DPA status for Xero / QuickBooks / FreeAgent (customer-selected, so confirm who is controller) | ⏳ Not started |
| V4 | Confirm the production VPS provider and record its assurance + DPA | ⏳ Blocked on hosting decision |
| V5 | Choose and record the off-host backup destination (same jurisdiction — `docs/gdpr.md`) | ⏳ Blocked on hosting decision |
| V6 | Confirm MFA on HetrixTools, GlitchTip, registrar, AI provider, business social | ⏳ Not started (Cyber Essentials §3 overlaps) |
| V7 | Confirm whether AI prompts are in scope for customer contracts; document privacy mode as the control | ⏳ Not started |

## Annual review template

Copy for each review cycle:

```
Vendor:            <name>
Service:           <what we use it for>
Tier:              Critical / High / Medium / Low
Reviewed on:       <date>          Next review:      <date + 12 months>
MFA enabled:       yes/no          Evidence:         <screenshot ref>
Data sent:         <fields>
DPA executed:      yes/no/n/a      Dated:            <date>
Assurance:         <SOC 2 / ISO / none + justification>   Period covered: <dates>
Sub-processors:    <list or "none known">
Offboarding:       <how we revoke + export>
Breach window:     <vendor's stated notification SLA>
Notes / changes:   <>
```
