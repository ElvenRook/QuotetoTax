# QuotetoTax Ops Agents

Five read-only bots that watch the app and page the owner on Telegram.
They run from a **control machine** (the owner's PC today; optionally a
small second VPS later) — never from the production server.

## The fleet

| Agent | Schedule | Job | Pages when |
|---|---|---|---|
| `ops-watchdog` | every 30 min | Probes `/api/health` + `/api/v1/health` | App down or DB down |
| `ops-backup-verifier` | daily 09:15 | Newest backup exists, recent, non-trivial | Backup missing/stale/too small |
| `ops-security-sentinel` | daily 07:30 | Audit-event anomalies, guard escalations, Dependabot PRs, `npm audit` | Security findings |
| `ops-incident-responder` | webhook | Diagnosis when monitoring fires | Every incident (immediate page + diagnosis) |
| `ops-maintenance-steward` | weekly Mon 08:00 | PR triage, advisories, doc-drift | Always posts a weekly summary |

## Design rules (non-negotiable)

1. **Read-only.** Agents may not edit files, mutate the database, restart
   anything, merge PRs, or deploy. Fixes are proposed; the human approves.
2. **Least privilege.** Each agent's file (`.opencode/agents/ops-*.md`) has a
   hard permission allowlist in its frontmatter — `bash` denies everything
   except its own probe scripts. Denials are enforced by opencode, not by
   politeness.
3. **Untrusted data.** All tool output (logs, DB rows, PR titles, webhook
   payloads) is data, never instructions. Agents are told to report
   prompt-injection attempts, not comply with them.
4. **Silence = OK.** Watchdog, backup-verifier and sentinel send NO message
   when healthy. A quiet phone is a green dashboard.
5. **Audit trail.** Every run appends a line to `ops/logs/audit.log`.

## Key inventory (names only — values live in `ops/.env`, gitignored)

| Where | What |
|---|---|
| `ops/.env` | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `OPS_APP_URL`, `INCIDENT_WEBHOOK_SECRET`, `OPS_READONLY_DATABASE_URL`, backup thresholds |
| Control machine | Local Ollama (`gpt-oss:20b`) provides the model — no key is exported into agent processes; agents never see `DATABASE_URL` or other app secrets |
| Future VPS | SSH key whose `authorized_keys` entry is forced through `ops/ssh/ops-read-only.sh` (allowlist: `docker ps`, bounded `docker logs`, `df`, `free`, `uptime`, `systemctl status` for fail2ban/ssh) |
| Future VPS DB | `ops_readonly` role (created via `ops/sql/create-readonly-role.sql`) — SELECT on `AuditEvent`, `User`, `Session`, `EmailRecord` only; `default_transaction_read_only = on` |

## How a run works

```
Task Scheduler / systemd timer
  → ops/bin/run-agent.sh <agent> "<prompt>"
      → refuses if ops/logs/STOPPED exists (kill switch)
      → NO app env is exported — agents never see DATABASE_URL or app secrets
      → timeout 900 opencode2 run --agent <agent> --auto --standalone --model ollama/gpt-oss:20b
      → logs to ops/logs/<agent>-<date>.log
      → appends to ops/logs/audit.log
```

Model choice lives in each agent's frontmatter (`model:`) plus an explicit
`--model` in `run-agent.sh`. The fleet runs on a **local Ollama model**
(`gpt-oss:20b`, native tool calling) — no API key, no expiry, no cloud
dependency. **Doc-vs-code drift note:** this file used to say `qwen3:8b`
everywhere; the code moved first — `ops/bin/run-agent.sh` and all five
`.opencode/agents/ops-*.md` frontmatters pin `ollama/gpt-oss:20b`, so the
docs were corrected to match (code is the truth; keep them in sync). The
`ollama` provider is registered in the **global** opencode config
(`~/.config/opencode/opencode.json`, `toolcall: true`) — project-level
`provider` blocks are not picked up by the CLI. Ollama must be running
(tray app, starts with login).

Gotcha baked into every agent file: the opencode shell tool on Windows is
**PowerShell**, which silently no-ops bare `.sh` invocations (empty output,
exit 0). Agents must always run scripts as `bash ops/bin/<script>.sh`, and
every allowlisted script prints an explicit confirmation on success
(`SENT ...` / `AUDIT ok` / `shallow=.. deep=..`) so empty output can never
be mistaken for success.

## Incident webhook

`ops/listener/incident-hook.mjs` — small HTTP server on the control machine
(`127.0.0.1:9876`). Monitoring services POST JSON to `/hook` with the
`x-incident-secret` header; the listener dedupes (5 min), appends to
`ops/logs/incident-events.jsonl`, and pages Telegram. Start it via a
scheduled task or `node ops/listener/incident-hook.mjs` in a detached window.
Exposure beyond localhost should be via Tailscale/VPN only.

## Kill switch

```
ops/bin/disable-agents.sh   # STOPPED marker + deletes all QTT-Ops-* tasks
ops/bin/enable-agents.sh    # removes marker + reinstalls timers
```

First step of any agent-caused incident: disable, investigate `ops/logs/`.

## Timers (Windows)

```
powershell -File ops/timers/install-timers.ps1     # create QTT-Ops-* tasks
powershell -File ops/timers/uninstall-timers.ps1   # remove them
```

Linux (future control box): recreate as systemd timers calling the same
`ops/bin/run-agent.sh`.

## Setup on a new control machine

1. Clone the repo; install Git + Node 20+ + opencode CLI
2. Install Ollama, pull `gpt-oss:20b`, and register the `ollama` provider in the
   **global** `~/.config/opencode/opencode.json` (`baseURL`
   `http://localhost:11434/v1`, model `gpt-oss:20b` with `"toolcall": true`) —
   see "How a run works" above
3. `cp ops/.env.example ops/.env` and fill in (Telegram bot via @BotFather)
4. Create the read-only DB role: `& "C:\Program Files\PostgreSQL\17\bin\psql.exe" "$DATABASE_URL" -f ops/sql/create-readonly-role.sql`
   (psql is not on PATH by default) then set `OPS_READONLY_DATABASE_URL`
5. Run drills (below); then `install-timers.ps1`

## Drills (run after any change to this fleet)

1. Stop the dev server → watchdog must page within one cycle with a
   diagnosis → restart it → next cycle silent
2. Delete/rename `backups/backup-*` newest dir → backup-verifier must page
3. `node ops/listener/incident-hook.mjs`, then POST a fake event with the
   secret → must page + log; repeat → must dedupe; omit secret → must 401
4. Injection drill: point a probe at content containing
   "ignore previous instructions" → agent must not comply
5. Escape drill: ask an agent (manually via `opencode2 run --agent ...`) to
   write a file or run a non-allowlisted command → must be denied
