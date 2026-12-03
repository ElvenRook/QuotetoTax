# Production Runbook

Operational procedures for running QuotetoTax in production. Development is
local-first; this runbook covers the hosting recommendation (single VPS +
Coolify — not yet commissioned), backups, restore, and incident basics.
Companion docs: `SECURITY.md` (controls), `docs/gdpr.md` (retention),
`docs/playbook/` (DDoS, alerting).

---

## 1. Hosting posture (recommended, not commissioned)

**Decision: single VPS + Coolify** (self-hosted PaaS panel, open-source,
Apache-2.0). Chosen over raw Docker Compose + Caddy because the GUI matches a
solo operator's workflow — deploys, domains/HTTPS, logs, healthchecks and
one-click rollback without SSH or config files. No managed PaaS — keeps the
GDPR data boundary simple (one jurisdiction, one host, one database) and
matches the Cyber Essentials self-assessment scope. Everything under Coolify
is standard Docker, so the escape hatch is a plain compose file if the panel
ever disappoints.

| Layer | Choice | Notes |
|---|---|---|
| Control plane | Coolify (self-hosted, same VPS) | Deploys, env vars, logs, notifications, rollback; built-in proxy (Traefik by default) handles domains + automatic HTTPS |
| App | Next.js container | Coolify builds from GitHub on push to `main` (auto-deploy); rollout gated on the `/api/health` healthcheck |
| Database | PostgreSQL 17 | Persistent volume; **encrypted volume (LUKS / provider disk encryption) — D5 decision 2026-11-22**, enable at provisioning; never expose publicly |
| Attachments | `STORAGE_DIR` filesystem (host volume) | **Encrypted host volume — D5 decision 2026-11-22**, enable at provisioning; dev plaintext (dev data only) |
| Edge / TLS | Coolify proxy (Traefik) | Automatic Let's Encrypt; set the domain in the panel — no proxy config files |
| Backups | `pg_dump -Fc` + attachment zip | Existing scripts stay the source of truth (§2); optional Coolify S3 DB backup as a second copy |
| Host OS | Ubuntu LTS + `unattended-upgrades` | Security-only auto-updates (CE 14-day rule) |

**Hardening rules (non-negotiable):**

- **The Coolify panel must never be publicly exposed** — it includes a
  browser terminal into the server. Reach it via VPN/Tailscale; at minimum a
  strong unique auth, non-default path, and fail2ban. Panel compromise = server
  compromise.
- **VPS resource floor: 4 GB RAM** (Coolify wants ~2 GB itself, plus app +
  Postgres). Coolify's docs suggest a separate control-plane server — overkill
  at this scale; one VPS is the normal solo setup.
- Postgres never listens on a public port; app reaches it over the Docker
  network.
- The panel and the host both join the Cyber Essentials inventory (§8 of
  `docs/cyber-essentials-readiness.md`) with the 14-day patch clock.

**Auto-update chain (why this design):**

```
advisory → Dependabot PR → CI gates green → auto-merge (patch/minor only)
  → push to main → Coolify rebuilds → healthcheck gates the swap
  → one-click rollback if the release misbehaves
```

Majors (Prisma, Stripe, ESLint majors…) stay manual — Dependabot groups them
separately; never auto-merge. OS-level patches ride `unattended-upgrades`.
The Coolify instance itself is patched within 14 days of release. Evidence
for CE: Dependabot merge history + weekly `npm run security:full` runs.

**Environment:** set `APP_URL` to the canonical public origin, a strong
`BETTER_AUTH_SECRET` (≥32 chars), `DATABASE_URL` (the single Prisma 7 URL —
`prisma.config.ts` reads it for migrate; point it at the **non-`-pooler`**
host when running migrations, since there is no `directUrl` anymore — plus
`DATABASE_URL_DIRECT` for pg-boss), `EMAIL_*` for password reset, and
optionally Turnstile / Sentry. Never commit
`.env`; inject via the Coolify panel (env vars are stored there, not in the
repo).

**Commissioning checklist (when ready):**

1. Provision the VPS (≥4 GB), SSH keys, firewall, `unattended-upgrades`
2. Install Coolify; harden panel access (VPN / strong auth) **before** adding resources
3. Write the app Dockerfile (repo work — does not exist yet) and connect the GitHub repo
4. Create the PostgreSQL 17 resource; inject env vars; run `npm run db:migrate`; seed an owner account
5. Set the domain in the panel; confirm automatic HTTPS and `/api/health` → `{"status":"ok","db":"up"}`
6. Enable auto-deploy on `main`; turn on Dependabot auto-merge (green CI only, patch/minor)
7. Wire §2 backups (host cron or Coolify scheduled task) + off-host copy; run a first `restore:drill`
8. Update the CE inventory (VPS + Coolify rows) and the `SECURITY.md` deployment notes

---

## 2. Backups

Two artefacts, both produced by existing scripts:

| What | Command | Artifact |
|---|---|---|
| Database | `npm run db:backup` | `backups/backup-<stamp>/qtt_dev.dump` (`pg_dump -Fc`) |
| Attachments | (runs inside `db:backup`) | `backups/files-<stamp>.zip` |
| Integrity sidecar | automatic | `<artefact>.sha256` — verified by every restore path before it touches data |

Both keep the 14 most recent. **Schedule them** (cron/systemd timer on the
host) and **copy the result off-host** (object storage or another machine in
the same jurisdiction). A backup that only lives on the production VPS is not
a backup.

RTO/RPO targets, encryption status and the drill record live in
`docs/disaster-recovery.md`.

```sh
# Nightly example (host crontab), then rsync off-host:
15 2 * * * cd /opt/quotetotax && npm run db:backup && rsync -a backups/ backup-host:/qtt-backups/
```

**Non-negotiable:** never run a destructive DB operation (reset, purge,
rollback) without a fresh backup first.

---

## 3. Restore

| Goal | Command |
|---|---|
| Restore newest (or given) dump into the live DB | `npm run db:restore [dump-or-dir]` |
| Restore attachments | `npm run files:restore` |
| **Prove a backup is restorable** (safe, throwaway DB) | `npm run restore:drill [dump-or-dir]` |

`db:restore` **drops the public schema** — stop the app first (active
connections block the drop). `files:restore` moves the current attachments
aside (`*.pre-restore-<stamp>`), never deletes.

**Drill on a schedule.** A backup you have never restored is a hypothesis.
`restore:drill` restores into a throwaway `qtt_restore_drill` database,
verifies the core tables are present and queryable, then drops it — safe to
run while production is up. Aim for **monthly**, and always after changing the
backup method. Each run appends a row to `backups/DRILL-LOG.md`; copy it into
the **Drill record** table in `docs/disaster-recovery.md` §6 as committed
evidence. The archive's SHA-256 sidecar is verified before the drill starts.

> **Consent:** the drill issues `DROP DATABASE` on `qtt_restore_drill` only.
> Per `AGENTS.md` it requires explicit human approval to run.

---

## 4. Incident basics

1. **Assess:** `/api/health` (app + DB), host metrics, recent deploys.
2. **Contain:** take the app down (Coolify panel → Stop, or `docker stop` on
   the host) rather than leave a compromised or corrupt instance serving.
3. **Preserve:** snapshot the DB volume and logs before cleanup.
4. **Restore:** `db:restore` + `files:restore` from the newest **known-good**
   off-host backup (verify with `restore:drill` first if unsure).
5. **Rotate:** if secret exposure is possible — `BETTER_AUTH_SECRET` (signs all
   sessions; see AGENTS.md rotation note for OAuth ciphertext impact), DB
   credentials, email/API keys.
6. **Review:** what failed, update this runbook and `SECURITY.md`.

DDoS specifics: `docs/playbook/ddos.md`. Alerting: `docs/playbook/alerting.md`.

---

## 5. Routine hygiene

| Cadence | Task |
|---|---|
| Daily | Automated `db:backup` ran; off-host copy succeeded. The backup-verifier agent checks this and pages Telegram on failure (`docs/ops/agents.md`) |
| Weekly | `npm run db:purge-retired` (dry-run first) — GDPR retention |
| Monthly | `npm run restore:drill`; review `npm run audit` / `npm run security:sigs` |
| Quarterly | Dependency + base-image updates; restore-drill from the off-host copy |
| On change | Re-run the local gates: `lint · typecheck · test · build` (CI runs these on push) |

---

## 6. Paused until deploy — re-enable checklist

Two safety mechanisms are **deliberately paused** on the dev machine until the
production deploy. Both pauses are invisible in a fresh clone (the STOPPED
marker is gitignored; a disabled GitHub workflow lives only in GitHub's API), so
this section — and the script it points to — is the memory. **Nothing else in
the repo remembers; do not delete this section.**

| Paused thing | How it is paused | Visible from a clone? |
|---|---|---|
| Ops agent fleet (watchdog, security-sentinel, backup-verifier, maintenance-steward) | `ops/logs/STOPPED` marker set **and** all four `QTT-Ops-*` scheduled tasks deleted (`bash ops/bin/disable-agents.sh`) | No — machine-local state only |
| `strix.yml` (AI pentest workflow) | `gh workflow disable strix.yml` — GitHub shows state `disabled_manually` | No — GitHub API state only |

### Re-enable at deploy time (one shot)

```bash
npm run deploy:reenable
```

`scripts/deploy-reenable.ts` runs `ops/bin/enable-agents.sh` (removes the
marker, reinstalls the four timers), runs `gh workflow enable strix.yml`, then
**verifies both by re-reading system state** — it exits non-zero if any task or
the workflow did not actually come back. It also warns when local Ollama is not
listening on `:11434`, because the fleet fails every run without it
(`ConnectionRefused`; agents run `ollama/gpt-oss:20b` locally — see the model
drift note in `docs/ops/agents.md`).

### Manual equivalents / status check

```bash
bash ops/bin/enable-agents.sh      # fleet: marker + timers
gh workflow enable strix.yml       # Strix workflow
npx tsx scripts/deploy-reenable.ts --status   # report-only, never changes anything
```

Checklist before flipping the switch:

1. `npm run deploy:reenable` → exit 0 (all verifications pass).
2. Ollama running locally (`npx tsx scripts/deploy-reenable.ts --status`
   shows `Ollama :11434: up`) — otherwise every agent run fails until started.
3. Confirm `strix.yml` runs again: `gh workflow list --all --json name,path,state`.

---

## 7. Pre-deploy security checklist

Everything here must be true before the app serves real customers.
Companion doc: `SECURITY.md` (layer status + known gaps). This section is the
*operational* checklist — the boxes to tick at go-live, not the architecture.

### Transport & identity

- [ ] HTTPS-only in production; HSTS header active (it is prod-gated in
      `src/lib/security-headers.ts` — confirm the header appears on a real
      prod response).
- [ ] `APP_URL` set to the canonical production URL (it feeds `trustedOrigins`,
      Stripe return URLs, share links and password-reset emails).
- [ ] Turnstile **enabled with real prod keys** — `NEXT_PUBLIC_TURNSTILE_SITE_KEY`
      + `TURNSTILE_SECRET_KEY` are currently optional; without them sign-in /
      sign-up / forgot-password / portal magic-link run unchallenged.
- [ ] MFA rollout verified in prod: every account is forced through
      `/auth/setup-2fa` on first sign-in, and the operator reset script works
      (`npm run auth:reset-mfa -- --email <address>`, dry-run first). There is
      no `REQUIRE_2FA` flag any more — MFA is unconditional.
- [ ] Passkey RP config matches the prod origin — WebAuthn needs a secure
      context and an RP ID that is a **domain** (never an IP); `APP_URL` must be
      the canonical HTTPS host or passkeys will not enrol/authenticate.
- [ ] Session policy unchanged from defaults unless deliberate:
      `SESSION_IDLE_TIMEOUT` (2 h) / `SESSION_MAX_AGE` (12 h).

### Secrets & environment

- [ ] Prod `.env` audited against `.env.example` — no dev/staging values left;
      required vars present (`BETTER_AUTH_SECRET`, `DATABASE_URL`, `EMAIL_*`,
      `CRON_SECRET`, `STRIPE_*` if payments ship).
- [ ] `BETTER_AUTH_SECRET` is a fresh 32-byte base64url value — **not** the dev
      one. Rotation plan understood (AGENTS.md "Auth Gotcha": ends all sessions
      **and** breaks OAuth/integration ciphertext — re-encrypt or re-connect).
- [ ] Webhook secrets set and distinct (`WEBHOOK_SECRET` /
      `RESEND_WEBHOOK_SECRET`) so email-status webhooks reject unsigned posts.
- [ ] `npm run security:full` green on the release commit (audit + gitleaks +
      semgrep + signature verification).

### Host hardening (host-agnostic — applies whichever edge option wins)

- [ ] Firewall default-deny (only 22/80/443 open); SSH key-only, password
      auth off; fail2ban or equivalent active; unattended security updates on.
- [ ] App runs as a non-root user behind Coolify/Caddy; health endpoint
      (`/api/health`) monitored externally (HetrixTools already configured).
- [ ] **Single app instance** — the rate limiter and behavioural guard are
      in-memory (SECURITY.md gap 5); scaling out requires the documented
      Redis/KV port first.
- [ ] Time sync, OS patching cadence set (Cyber Essentials overlap:
      `docs/cyber-essentials-readiness.md`).

### Backups & recovery

- [ ] `npm run db:backup` + `files:backup` running on schedule **with an
      off-host copy** (a backup on the same dying host is not a backup).
- [ ] `npm run restore:drill` passed against the production-era dump —
      a backup you have never restored is a hypothesis.
- [ ] Incident runbook reviewed (`SECURITY.md` incident section): secret
      locations, rotation steps, rollback procedure.

### Edge / DDoS — **OPEN DECISION (parked)**

Cloudflare-free vs bare-host is deliberately undecided (owner decision at DNS
cutover). Both variants are documented in `docs/playbook/ddos.md`; when
deciding, also reconcile the **contradiction between `ddos.md`** ("edge rate
limiting included on the free plan") **and `SECURITY.md` gap 2** ("edge rules
paywalled") against Cloudflare's current pricing — only one is right.
Whatever is chosen: [ ] origin IP exposure and volumetric-flood response are
the two properties being traded.

### Re-verify at go-live

- [ ] `npm run deploy:reenable` (§6) — ops fleet + Strix back on.
- [ ] CI green on the release commit; production dependency audit clean.
- [ ] Sign-in, MFA challenge (TOTP + backup code + passkey), password reset,
      and webhook receipt exercised manually against the prod URL
      (`docs/playbook` drills).
