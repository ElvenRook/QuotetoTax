# Log Retention Policy

How long each class of log and record is kept, who enforces it, and what
happens at the end (SOC 2 **CC7.2**, GDPR Art. 5(1)(e) storage limitation).

- **Status:** policy proposed 2026-11-21 — **enforcement mostly not built** (see §4)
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
| 3 | **`AuditEvent`** (auth, mutations, guard blocks) | Postgres | **12 months** | *nothing* | ❌ **unbounded today** |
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

## 2. Why 12 months for `AuditEvent`

- **SOC 2 needs the whole observation window.** If the Type II window is 6–12
  months (`docs/soc2-implementation-roadmap.md`), audit evidence must survive
  it with margin. **If the window is set longer than 12 months, raise this
  number to match** — the two decisions are coupled.
- **GDPR needs a limit.** `AuditEvent.ip` is personal data; `metadataJson`
  carries no PII by convention (`SECURITY.md`) but the IP alone is enough to
  require an end date.
- **12 months** is the common floor for security/audit logs and comfortably
  covers a first observation window.

---

## 3. Open items

| # | Item | Why it matters |
|---|---|---|
| L1 | **`AuditEvent` grows without bound** — no purge, no `retainedUntil` column | The single biggest gap in this policy. Needs a ratification first: *deleting audit evidence automatically is not something to ship without an owner decision.* Proposed: add an age-based purge to `scripts/purge-retired-invoices.ts` (or a sibling script), dry-run by default, `--older-than 12mo`, never touching rows referenced by a live invoice |
| L2 | `AiGeneration` has no retention field | Same shape as L1; decide 12 months and add a column or delete-on-schedule |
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
