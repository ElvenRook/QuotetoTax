# Cyber Essentials — Readiness Pack

Preparation artefacts for UK **Cyber Essentials** certification (NCSC-backed,
IASME-delivered). This is an *organisation-level* IT certification — it certifies
our devices/accounts/cloud services, **not** the QuotetoTax codebase (that's
what `SECURITY.md`, pen tests and the SOC 2 roadmap cover).

- **Status:** **prep kicked off 2026-11-22** — status table added below; self-assessment not yet applied
- **Target level:** basic Cyber Essentials first (self-assessment); Plus later if
  customers want hands-on assurance
- **Scheme version:** Danzell (Requirements for IT Infrastructure v3.3),
  effective 27 Apr 2026 — assessments after that date use this question set
- **Official refs:** [NCSC overview](https://www.ncsc.gov.uk/cyberessentials/overview) ·
  [IASME](https://iasme.co.uk/cyber-essentials/) ·
  [PPN 014 (gov contracts)](https://www.gov.uk/government/publications/ppn-014-cyber-essentials-scheme/ppn-014-cyber-essentials-scheme-html) ·
  [v3.3 requirements PDF](https://www.ncsc.gov.uk/files/cyber-essentials-requirements-for-it-infrastructure-v3-3.pdf)

---

## 0. Prep status (started 2026-11-22 — "water-tight" push)

Owner decision 2026-11-22: **start the Cyber Essentials prep now**, aiming for a
self-assessment with no auto-fail conditions where the org controls them.

| CE area | Requirement | Status | Notes / owner action |
|---|---|---|---|
| A. Devices | Full-disk encryption on all business devices; screen lock ≤10 min; firewall on; Defender on | ☐ | Repo confirms policy intent; owner must confirm BitLocker + device state today |
| B. Accounts | MFA on every listed account (§3) | ☐ | Repo-side app MFA ✅; org-side account sweep = owner action (V6) |
| C. Secure config | §4 checklist complete | ☐ | Repo evidence available; owner confirms device/router state |
| D. Patching | §5 14-day rule policy adopted | ✅ | Policy drafted in §5; evidence (Windows Update history, `npm run security:full`) to be captured at assessment |
| E. Services | MFA on all SaaS rows (§2 inventory) | ☐ | Owner action: MFA verification sweep |
| F. Boundaries | Backups encrypted + off-host; app edge controls | ✅/☐ | Backups: encryption open (DR §5), off-host pending hosting; app edge = rate limits/Turnstile/guard |

**Current blockers for applying:** owner-side account/device confirmations
(MFA sweep, full-disk encryption) + hosting decision (backups off-host, encrypted
volume) before the questionnaire can be honestly answered.

---

## 1. What we're signing up for

| | Cyber Essentials | Cyber Essentials Plus |
|---|---|---|
| Method | Verified self-assessment questionnaire | Same questionnaire + external technical audit |
| Fee (IASME, banded by headcount) | **£320+VAT** micro (0–9), £440 small (10–49) | From ~£1,400+VAT (quoted) |
| Includes | £25k cyber liability insurance + 24/7 helpline (whole-org cert, turnover < £20m, terms apply) | Same once CE held |
| Validity | 12 months, annual renewal | 12 months |

Five control themes: **firewalls · secure configuration · security update
management · user access control · malware protection**.

**Danzell auto-fails** (instant fail regardless of the rest of the answers):

1. MFA not enabled on **any** cloud service where it's available (even if paid)
2. High-risk/critical patches not applied within **14 days**
3. Unsupported (end-of-life) software on any in-scope device
4. Cloud services that store/process our data cannot be excluded from scope

## 2. Scope statement (draft)

> Fill in the bracketed fields, then paste into the IASME assessment portal.
> Whole-organisation scope is required to qualify for the bundled insurance.

**Legal entity:** [legal name] · Companies House no. [n/a or number] ·
[address] · UK-domiciled · headcount [1–9 → "micro"] · turnover [< £20m]

**Scope:** the whole organisation. All business is conducted from
[1–N] Windows 11 development/operations machine(s) and the services listed in
the inventory below. There is no separate office network: machines join the
[home/business] broadband network and act as both workstation and local
application server (local PostgreSQL 17 on [machine name]). No staff use shared
or public workstations. Exclusions: [none / justify in writing — Danzell
requires justification for every exclusion].

**In-scope inventory** (update when anything is added; "who implements" split
for cloud per v3.3):

| Asset / service | Type | Purpose | In scope | Notes |
|---|---|---|---|---|
| [Windows 11 PC name] | Device | Dev, ops, local Postgres server | ✅ | Auto-update on, Defender on (see §5) |
| Local PostgreSQL 17 | Software on device | App database (`qtt_dev`) | ✅ | Patched via package updates (see §6) |
| [Any second laptop/phone used for business] | Device | Business comms | ✅ | Screen lock + MFA on mail |
| GitHub (source, Actions history) | Cloud (SaaS) | Source control | ✅ | Org config: MFA enforced (see §4) |
| Business email ([provider]) | Cloud (SaaS) | Mail, password resets, cert correspondence | ✅ | MFA required |
| HetrixTools | Cloud (SaaS) | Uptime monitoring | ✅ | MFA if offered |
| GlitchTip / Sentry | Cloud (SaaS) | Error tracking | ✅ | DSN only; MFA if offered |
| Stripe (dashboard) | Cloud (SaaS) | Payments | ✅ | MFA mandatory (available) |
| Xero / QuickBooks / FreeAgent (dev + prod tenants) | Cloud (SaaS) | Integrations | ✅ | MFA on all admin accounts |
| Domain registrar + DNS | Cloud (SaaS) | DNS for app domain | ✅ | MFA; lock enabled |
| Backup destination ([location]) | Storage | `db:backup` / `files:backup` archives | ✅ | Off-machine copy; encryption at rest |
| Consumer/social accounts for the business (e.g. LinkedIn) | Cloud (SaaS) | Marketing | ✅ | Danzell: cannot be excluded |

## 3. MFA checklist (auto-fail if missing where available)

Enable on **every** account below before applying; re-check at renewal.

| Service | MFA available? | Enabled? | Method | Done |
|---|---|---|---|---|
| Business email | Yes | ☐ | [authenticator app] | ☐ |
| GitHub (personal + org owner) | Yes | ☐ | authenticator app | ☐ |
| Domain registrar / DNS | Yes | ☐ | | ☐ |
| Stripe | Yes | ☐ | | ☐ |
| HetrixTools | Yes | ☐ | | ☐ |
| GlitchTip | Yes | ☐ | | ☐ |
| Xero / QB / FreeAgent | Yes | ☐ | | ☐ |
| Cloud backup provider (if any) | Yes | ☐ | | ☐ |
| LinkedIn / other business social | Yes | ☐ | | ☐ |
| Windows Hello / PIN on devices | Yes | ☐ | device unlock | ☐ |

App-side note: QuotetoTax *ships* mandatory MFA to its users — every account
must enrol TOTP before it can reach any page or API, passkeys (platform +
roaming hardware keys) are an additional primary credential, and the gate has
no disable switch or env flag (Better Auth `twoFactor` + `passkey` plugins,
`Session.mfaVerified`). That's product, not our own org hygiene; the table
above is the org side. Operator recovery for a lost authenticator is
`npm run auth:reset-mfa -- --email <address>` (audited).

## 4. Secure configuration checklist

- [ ] Windows Defender real-time protection **on**, not disabled by policy
- [ ] Windows firewall **on** for all profiles; no unnecessary inbound ports
- [ ] Router: admin password changed from default; WPA2/3; remote admin off the
      internet; UPnP off if present (home broadband router is out of CE scope
      as ISP equipment, but we configure it defensively anyway)
- [ ] No default/blank passwords on any in-scope device or service (audit: none found)
- [ ] Unused software uninstalled (e.g. trialware, old tools)
- [ ] Unused accounts disabled (old GitHub tokens, stale OAuth grants)
- [ ] Autorun/autoplay disabled
- [ ] Full-disk encryption on (BitLocker or equivalent) on business devices
- [ ] Screen lock ≤ 10 min idle

## 5. Patching process (14-day rule, auto-fail)

Policy we can paste into the questionnaire:

> Windows Update and application auto-update are enabled on all in-scope
> devices. High-risk and critical security updates (OS, applications,
> firmware) are applied within 14 days of release; browser and Node.js
> runtime updates are applied at least monthly and immediately when rated
> critical. End-of-life software is removed rather than left running.
> Dependency updates are surfaced by Dependabot (weekly) and `npm audit`
> (`npm run security:full` runs `npm audit`, gitleaks, semgrep and
> `npm audit signatures`); critical advisories on runtime dependencies are
> patched the same week.
> Local PostgreSQL minor updates are applied within 14 days of release.

Evidence to keep: a screenshot or note of Windows Update history at
assessment time; last-run dates of `npm run security:full`.

## 6. Mapping: CE question areas → existing repo evidence

Assessors like concrete artefacts. Most answers already exist in this repo:

| CE theme | Evidence already in the repo |
|---|---|
| Firewalls / boundary | Device firewall on (§4); app-level edge: rate limits, Turnstile, behavioural guard (`SECURITY.md` layer table) |
| Secure configuration | `SECURITY.md` "Layer status" (auth hardening, header/CSP config, secret handling); no committed secrets (`.env` git-ignored, gitleaks in `security:full`) |
| Security updates | §5 policy above; Dependabot + `npm audit` via GitHub; runtime pinned in lockfile |
| User access control | Single-operator model - every mutation guarded by `requireApiUser()`/`requireOrg()`; no shared accounts; **mandatory TOTP MFA + passkeys for every user** (no bypass, no disable); admin access = device login only (least privilege by design) |
| Malware protection | Windows Defender (§4); file-upload hardening in app (magic-byte sniffing, `assertSafePath` — `SECURITY.md` §12); supply-chain scanning (`security:full`) |
| Backups / resilience | `npm run db:backup` (pg_dump + attachment zip, 14 kept) + `files:backup`; restore runbook in `AGENTS.md` |
| Incident response | `SECURITY.md` runbook (severity levels, triage, alerting, evidence preservation) |
| Data protection posture | `docs/gdpr.md` (Art. 32 alignment; CE certificate strengthens the "appropriate measures" story) |

## 7. Application steps (when ready to pay)

1. Work through §2–§4 until every box is true on **all** machines/accounts
2. Pick an IASME certification body (fees are IASME-set and identical; bodies
   differ in support — Fig, Layer 7, AIS, Cyber Tec etc. all sell it online)
3. Register, download the Danzell question set first, answer in the portal
4. Director/board member **e-signs** the declaration (truth of answers +
   responsibility for ongoing compliance for 12 months)
5. Assessor marks; expect up to three feedback rounds on a first submission
   (~6 hours answering once prepared)
6. Receive certificate → add badge/claim to marketing + customer contracts;
   add renewal date to calendar

## 8. Annual renewal checklist

- [ ] Re-run §3 (MFA) and §4 (config) checklists — services/accounts change
- [ ] Confirm 14-day patching held all year (check update history)
- [ ] Update §2 inventory (new tools, new devices, decommissioned kit)
- [ ] Re-apply (fee ~£320+VAT); director re-signs
- [ ] If the VPS + Coolify production stack is live by then (`docs/production-runbook.md` §1): add the VPS and the Coolify panel to the §2 inventory — both are in-scope devices/services with the 14-day patch clock; re-scope with the
      IaaS/PaaS/SaaS responsibility split — host OS patching stays ours, Coolify automates container lifecycle (`SECURITY.md` deployment notes)

## 9. Why bother (tracking note)

Unlocks public-sector / large-supply-chain tenders (PPN 014), free £25k
cyber insurance + incident helpline, a trust signal for trades customers who
get asked the same question by their own clients, and an annual forcing
function for the hygiene above. UK gov research: organisations with the CE
controls make 92% fewer cyber-insurance claims. Cost of *not* certifying is
mostly invisible until a procurement question appears — prep here makes the
actual application a copy-paste exercise.
