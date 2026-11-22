# Log Retention Policy

How long each class of log and record is kept, who enforces it, and what
happens at the end (SOC 2 **CC7.2**, GDPR Art. 5(1)(e) storage limitation).

- **Status:** policy proposed 2026-11-21; **retention approach adjusted
  2026-11-22** per owner decision — see the note under §2
- **Cross-refs:** `docs/gdpr.md` (business-data retention), `docs/disaster-recovery.md`
  (backups), `docs/log-query-runbook.md` (how to search), `docs/soc2-implementation-roadmap.md` #7

> **The rule this policy follows:** keep security logs long enough to cover the
> SOC 2 observation window, and no longer — `AuditEvent` stores `ip`, which is
> personal data under GDPR, so "keep forever" is not an option.

---

## 1. Retention schedule

| # | Class | Where it lives | Retention | Enforced by | Status |
|---|---|---|---|---|---|
| 1 | Structured JSON app logs (`src/lib/log.ts`, `x-request-id`) | Host stdout / log files | **30 days** | logrotate on host | ❌ not built — hosting not commissioned |
| 2 | Host auth + service logs (sshd, fail2ban, Coolify) | Host | **30 days** | logrotate | ❌ not built |
| 3 | **`AuditEvent`** (auth, mutations, guard blocks) | Postgres | **purpose-based (UK-law)** | *nothing* | ❌ **unbounded today** — retention method adjusted 2026-11-22 (see §2) |
| 4 | Error events | GlitchTip cloud | **90 days** (vendor free tier) | vendor | ✅ vendor-imposed |
| 5 | CI / workflow run logs | GitHub Actions | **90 days** (GitHub default) | vendor | ✅ vendor-imposed |
| 6 | Backups + `.sha256` sidecars | `backups/` | **14 runs rolling** | `db:backup` / `files:backup` | ✅ built |
| 7 | Invoices + client data | Postgres | **6 years from issue** | `db:purge-retired` | ✅ built (`docs/gdpr.md`) |
| 8 | Rejected quotations | Postgres | **12 months from rejection** | `db:purge-retired` | ✅ built |
| 9 | `EmailRecord` | Postgres | per-row `retainedUntil` | retention machinery | ✅ built |
| 10 | `AiGeneration` audit rows | Postgres | *no field defined* | — | ❌ open item (§3) |
| 11 | Git history | GitHub | indefinite | — | ✅ intentional (supply-chain evidence) |

**Not logs, but frequently confused with them:** `docs/gdpr.md` governs rows 7–9.
Business-data retention is driven by statute and customer requests; log
retention is driven by security need. They never share a schedule.

---

## 2. Why the retention now tracks UK law / purpose, not a fixed window

- **SOC 2 needs the whole observation window.** If the Type II window is 6–12
  months (`docs/soc2-implementation-roadmap.md`), audit evidence must survive
  it with margin; if the window is longer, raise the retention to match.
- **GDPR needs a limit** — `AuditEvent.ip` is personal data, so "keep forever"
  is not an option. The correct legal anchor is **Art. 5(1)(e) storage limitation**:
  personal data must be kept no longer than necessary for the purpose it was
  collected for, and deleted when that purpose ends.
- **2026-11-22 owner decision:** the retention basis is now **"purpose-based,
  per current UK GDPR / ICO guidance"** rather than a blanket fixed number.
  The SOC 2 observation window still informs the minimum floor (evidence must
  survive the window); the GDPR purpose-based ceiling decides when to purge.
- **12 months** was a practical SOC-2-era floor and is retained as the *starting
  point* for security/audit logs — but the end state should be purpose-based,
  not arbitrary.

---

## 3. Open items

| # | Item | Why it matters |
|---|---|---|
| L1 | **`AuditEvent` grows without bound** — no purge, no `retainedUntil` column | Owner decision 2026-11-22: move to **purpose-based UK-law retention** (see §2). Needs the implementation work: age-based purge by purpose/age, dry-run by default, `--older-than <policy>`, never touching live-invoice-referenced rows |
| L2 | `AiGeneration` has no retention field | Same shape as L1; apply the same purpose-based treatment once decided |
| L3 | Host log rotation | Blocked on hosting (`docs/production-runbook.md` §1). Once live: `logrotate` with `rotate 30`, `compress`, `delaycompress` for app + Coolify logs |
| L4 | Archive path for logs older than 30 days | Cheapest correct answer: compress into the same off-host `BACKUP_OFFHOST_TARGET` copy (same jurisdiction, `docs/gdpr.md`). **No S3/GlitchTip-tier archive vendor is chosen yet** — do not assume one |
| L5 | GlitchTip free-tier quota (1k events/mo) | A quota problem, not a retention one; alerting degrades at quota (`docs/playbook/alerting.md`) |

---

## 4. Enforcement status (the honest read)

| Row | Enforced? |
|---|---|
| 4, 5 | ✅ by the vendor — nothing for us to build |
| 6, 7, 8, 9 | ✅ by scripts that already exist and are tested |
| 1, 2, 3, 10 | ❌ **nothing enforces these today** |

So: **backups and business data are governed; logs are not.** Rows 1–2 are
blocked on hosting; row 3 needs the ratification in L1. Until L1 lands, the
correct statement to an auditor is *"audit logs are retained indefinitely pending
a documented limit"* — not *"retained for 12 months"*.

---

## 5. Review

Re-read alongside `docs/vendor-risk-register.md` annually, and immediately
when: the observation window length changes (§2), a new log class appears, or
`docs/gdpr.md` changes.
