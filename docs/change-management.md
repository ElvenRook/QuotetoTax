# Change Management

How a change gets from an idea to production, who approves it, and how it can
be undone (SOC 2 **CC8.1**).

- **Status:** drafted 2026-11-21 — reflects the repo **as it is today**
- **Open decision:** branch protection (§3) — this is the one CC8.1 item that
  needs an owner call, not a code change
- **Companions:** `AGENTS.md` (gates + conventions), `docs/production-runbook.md`
  §7 pre-deploy checklist, `SECURITY.md` (controls)

---

## 1. Current state (verified 2026-11-21)

| Control | Status | Evidence |
|---|---|---|
| Quality gates on every change | ✅ | `ci.yml` — lint · typecheck · test · build · prod dependency audit, on push **and PR** to `main` |
| Secret scanning | ✅ | `security.yml` gitleaks (full history) on push/PR + weekly; `.gitleaks.toml` |
| SAST | ✅ | `security.yml` semgrep job over `src/` |
| Dependency auditing | ✅ | `security.yml` weekly + push/PR; `npm audit` gate in `ci.yml`; Dependabot weekly PRs |
| Pre-commit secret hook | ⚠️ machine-local | `.git/hooks/pre-commit` runs `gitleaks protect --staged` — **not versioned**, so a fresh clone must reinstall it |
| Commit convention | ✅ | Conventional commits (`feat:` / `fix:` / `docs:` / `chore:`) |
| Action pinning | ✅ | All Actions pinned to commit SHA; Docker image pinned by digest |
| Automated deploy | ❌ deferred | No `deploy.yml` — hosting not commissioned (`docs/production-runbook.md` §1); Coolify will gate deploys on `/api/health` |
| **Branch protection on `main`** | ❌ **off by design** | GitHub API: `404 Branch not protected` |
| Peer review before merge | ❌ not required | Direct pushes to `main` are the normal path (`AGENTS.md`) |
| Change tickets / CAB | ❌ none | Solo operator — the commit message *is* the record |

---

## 2. Why there is no branch protection today

The repo is deliberately **local-first**: no auto-deploys, no branch
protection, `main` accepts direct pushes. That is a real workflow choice with
real trade-offs — it makes iteration fast for a single operator, and it means
**nothing physically prevents an unreviewed or broken change from landing**.
The compensating controls are the CI gates, the pre-commit hook and the
conventional-commit history, all of which run *after* the push rather than
before it.

**This is the honest CC8.1 gap.** An auditor reading CC8.1 expects evidence
that changes are authorised and reviewed before production. Today we can show
"every change was gated by an automated pipeline", but not "every change was
reviewed by a second person".

---

## 3. Open decision — branch protection — **DECIDED 2026-11-22**

| Option | What it gives | What it costs |
|---|---|---|
| **A. Status quo** — document the compensating control | Zero friction; matches solo workflow | Weaker CC8.1 story; relies on the auditor accepting automation as review |
| **B. Protection, reviews waived** — require PRs + green checks, `required_approving_review_count: 0` | Every change goes through a PR with a green gate; still self-mergeable | Slight friction; still no second reviewer |
| **C. Protection + 1 required review** | Full CC8.1 peer-review evidence | **Unusable solo** — nobody else can approve; blocks all work |

**Recommendation: B** (as stated 2026-11-21).

**Decision recorded 2026-11-22 (owner):** **Option B — go with PRs.**

- A pull request is now the required vehicle for any change to `main`.
- The PR must be green (`ci.yml` + `security.yml`) before merge.
- A human (the owner) must approve the change **before merge — always**.
- The PR may then be merged by that approving human (self-merge is acceptable
  only because the reviewer *is* the owner — there is no second person).

**Remaining step:** flip the GitHub repo setting to require pull requests
(baseline branch protection) — noted as the one open technical action from
this decision; the *policy* part is now settled.

**Rationale recorded:** solo operator, no second contributor exists; CI gates
plus the owner-approval-before-merge give the auditor the PR evidence they want
without the unusable 1-reviewer setup.

---

## 4. Change classifications

| Class | Examples | Approval | Gate |
|---|---|---|---|
| **Standard** | Docs, tests, Dependabot patch/minor bumps, formatting | None beyond green CI | `ci.yml` + `security.yml` |
| **Normal** | Features, refactors, schema migrations, new env vars | Self-review against this doc + `AGENTS.md` | Local gates **before** push, then CI |
| **Emergency** | Actively exploited vulnerability, data-loss bug | Self-review, **but** post-hoc written review within 48 h | Local gates + CI; may skip local gates only if the app is down — CI still runs |

**Emergency changes never skip the CI gate** — it is automatic on push. Only
the *local* pre-push gates may be skipped, and only when the service is
unusable; the reason goes in the commit body.

---

## 5. What actually gates a change

```
1. pre-commit hook      gitleaks protect --staged        (machine-local)
2. local gates          lint → typecheck → test → build  (AGENTS.md order)
                        + node scripts/ratios.cjs if a colour token changed
3. push to main
4. CI                   ci.yml  — lint · typecheck · test · build · prod audit
5. Security             security.yml — gitleaks · dependency audit · semgrep
6. (at deploy)          Coolify health gate on /api/health, one-click rollback
```

Failure at any of 4–5 blocks the deploy path (once deploys exist). Today it
blocks the *commit from being considered done*.

---

## 6. Schema migrations — the highest-risk change class

Migrations change production data structure and are the changes most likely to
need a rollback.

- **Committed changes:** `npm run db:migrate` — creates a versioned migration
  under `prisma/migrations/` **and** applies it. This is the path that ships.
- **Never in CI/production:** `db:push` (no migration history; dev convenience
  only) and `migrate reset` / `db push --force-reset`.
- **Destructive operations** (DROP/TRUNCATE/unscoped DELETE, `migrate reset`,
  `db push --accept-data-loss`) require **explicit real-time human approval**
  per `AGENTS.md` — the agent must stop, name the exact command, state what
  data is lost, and wait. The standing exemption covers only the test suite's
  throwaway `qtt_t_*` schemas.
- **Back up first:** `npm run db:backup` before any destructive operation. No
  exceptions (`AGENTS.md` non-negotiables).
- **Drift check:** `npm run db:check-drift` verifies the migration ledger.

---

## 7. Deployment

**Not yet commissioned.** When it is (`docs/production-runbook.md` §1):

1. Push to `main` → Coolify builds → rollout gated on `/api/health`
2. `/api/health` is **liveness only** (no DB check, deliberately, so a cold
   database can't kill a rollout); `/api/v1/health` is the deep readiness probe
3. Rollback: Coolify one-click rollback to the previous release — **take a
   fresh `db:backup` first** if the release included a migration
4. Post-deploy verification: §7 of the runbook (pre-deploy security checklist)
   + `docs/playbook` drills

---

## 8. Emergency rollback

| Situation | Action |
|---|---|
| Bad release, no schema change | Coolify → Rollback to previous release |
| Bad release **with** schema change | `db:backup` → deploy previous release → restore or write a forward-fix migration (never hand-edit production) |
| Suspected compromise | Runbook §4: contain → preserve → restore → rotate → review; `SECURITY.md` severity ladder |
| Dependency introduced a vuln | Revert the Dependabot PR; `npm run audit` to confirm |

---

## 9. Evidence to retain for an auditor

- Commit history on `main` (conventional messages, author, timestamps)
- `ci.yml` + `security.yml` run history per commit — green/red, no gaps
- Dependabot PRs (grouped, squash-merged) + `npm audit` output
- Migration ledger under `prisma/migrations/`
- `backups/DRILL-LOG.md` + the drill table in `docs/disaster-recovery.md` §6
- Pre-deploy checklist sign-off (`docs/production-runbook.md` §7)
- This document + the recorded §3 decision

---

## 10. Review

Re-read this document whenever the workflow changes (new contributor, branch
protection turned on, deploys commissioned) and at least annually alongside
`docs/vendor-risk-register.md`.
