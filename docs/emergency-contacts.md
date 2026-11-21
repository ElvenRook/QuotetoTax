# Emergency Contacts

Who to call when something breaks, and where every secret lives so it can be
rotated (SOC 2 **CC7.2**, supports `docs/escalation-matrix.md`).

> **This file contains no secrets — by design.** It lives in the repo so it is
> readable *when the app and the password manager are unreachable*. Actual
> credentials belong in the password manager (§3). Never commit a value here.

- **Status:** drafted 2026-11-21 — **vendor contacts still TBD** (the open column is the work)
- **Storage:** repo (this file) + password manager for credentials; consider a
  printed copy if the incident is "the machine is gone"

---

## 1. Vendor contacts

Fill the **Open** column during the first review. Have the account ID / last
4 chars of the card / a recent invoice ready before contacting anyone.

| Vendor | What for | Channel | Account ref | Open? |
|---|---|---|---|---|
| Production VPS host | Server down, abuse notice, disk full | TBD (support portal / ticket) | TBD | ⏳ blocked on hosting decision |
| Email provider (`EMAIL_PROVIDER`) | Password-reset mail not arriving, spam sent from the account, compromised sending key | SMTP provider **or** Resend dashboard → Support | sending domain | ⏳ |
| GitHub | Repo access lost, Actions compromised, leaked credential in history | https://support.github.com · Security advisory reporting | org `ElvenRook` | ⏳ |
| Domain registrar / DNS | Domain hijack risk, DNS not resolving, TLS failures | registrar support | domain name | ⏳ |
| Stripe | Payment failures, disputed charge, compromised platform key | https://support.stripe.com · security@stripe.com | platform account | ⏳ |
| GlitchTip | Error tracking outage / quota exhaustion | app.glitchtip.com support | project | ⏳ |
| HetrixTools | Uptime alerts not arriving (check this *first* — it is your early warning) | support in dashboard | monitor IDs | ⏳ |
| Cloudflare (Turnstile) | Sign-in challenge failing for all users | https://support.cloudflare.com | site key | ⏳ (if enabled) |
| Accounting connectors (Xero / QuickBooks / FreeAgent) | OAuth connection broken, import failing | provider developer support | app registration ID | ⏳ |
| AI provider | Generation failures / quota / suspected data exposure | provider support | key prefix (never the full key) | ⏳ |
| **ICO** (UK data regulator) | Personal-data breach — **72-hour** notification | https://ico.org.uk · 0303 123 1113 | — | ✅ statutory, no account needed |

---

## 2. Internal contacts

| Role | Contact | Notes |
|---|---|---|
| Primary responder / owner | _(fill in)_ | Sole responder today (`SECURITY.md`) |
| Backup responder | **N/A — solo** | Re-evaluate when a second contributor joins (`docs/escalation-matrix.md` §1) |
| Professional advice | _(fill in: accountant, solicitor)_ | Needed for breach / contract questions |

---

## 3. Secret locations & rotation

No values — locations and blast radius only. Full detail in `AGENTS.md`
("Auth Gotcha") and `docs/production-runbook.md` §7.

| Secret | Lives in | Rotation breaks |
|---|---|---|
| `BETTER_AUTH_SECRET` | Host env (Coolify panel) / local `.env` | **All sessions end** *and* OAuth/integration ciphertext becomes unreadable (AES-256-GCM key = SHA-256 of this value) — needs a re-encryption or re-connect plan |
| `DATABASE_URL` | Host env / `.env` | App + migrations; restart required |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Host env | Payment API calls; webhook signature verification (replay in Stripe dashboard) |
| `RESEND_API_KEY` / `EMAIL_PASS` + `EMAIL_*` | Host env | Password reset + all outbound mail |
| `WEBHOOK_SECRET`, `RESEND_WEBHOOK_SECRET` | Host env | Email-status webhook signature checks |
| `CRON_SECRET` | Host env | Daily overdue-invoice sweep |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Host env | Google sign-in button |
| `XERO_*` / `QUICKBOOKS_*` / `FREEAGENT_*` | Host env + tokens **encrypted in DB** | Accounting imports; tokens must be re-obtained |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` | Host env / build | Bot challenge — unset means sign-in runs unchallenged |
| `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` | Host env | Error alerting goes silent — treat as an outage, not a cleanup |
| Telegram bot token (`ops/.env`, gitignored) | Ops machine | All ops paging (watchdog, backup verifier) |
| GitHub Actions secrets (`STRIX_LLM`, `LLM_API_KEY`) | Repo settings | Strix pentest only — currently paused (`docs/production-runbook.md` §6) |

**Rotation order for a suspected SEV-1:** revoke sessions first, then rotate
the exposed credential, then whatever else it could reach. Never rotate
`BETTER_AUTH_SECRET` "just in case" without the re-encryption plan — it does
not invalidate password hashes, but it does strand every OAuth connection.

---

## 4. Pre-incident checklist

- [ ] This file's §1 **Open** column filled in — contacts you have never looked up are contacts you will not find at 3 a.m.
- [ ] Password manager holds every secret in §3, with the rotation impact noted
- [ ] `docs/emergency-contacts.md` reachable offline (printed or on a phone)
- [ ] ICO notification route understood (72 h, `docs/escalation-matrix.md` Rung 3)
- [ ] Reviewed annually alongside `docs/vendor-risk-register.md` and `docs/escalation-matrix.md`
