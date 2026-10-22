# Alerting Playbook

How this app tells you something is broken, and what to wire up so it pings you instead of silently failing.

## Current state (2026-09)

| Channel | Status | What it covers |
|---------|--------|----------------|
| GlitchTip (error tracking) | Wired (2026-09), DSN pair set in Railway | Server errors (`captureServerError`), client API errors (`client-error-monitor`), unhandled exceptions. Sentry-compatible protocol — any DSN works (Sentry free Developer plan = documented fallback). **Out-of-band alerting:** GlitchTip Project Alert → email. Free tier 1k events/mo (throttles at quota). |
| Structured logs | Wired | JSON lines with `x-request-id` correlation — greppable but no paging. |
| `/api/health` | Wired | Liveness probe — 200 `{"status":"ok"}`. **Deploy healthcheck** (Railway) — intentionally no DB check so cold Neon connects can't kill a rollout. |
| `/api/v1/health` | Wired | **Deep readiness** — runs `SELECT 1`; 200 `{"status":"ok","db":"up"}` / 503 `{"status":"degraded","db":"down"}`. Target of the external uptime monitor only — **never** point the deploy healthcheck here. |
| Outside-in uptime (HetrixTools free) | Wired (2026-09) | Two 1-minute monitors: `/api/health` (process crashed) and `/api/v1/health` (DB down). Email alerts to the owner. Free-forever tier: 15 monitors, multi-location, no activity requirement. |
| Telegram ops bot | Wired (2026-10) | `@Quotetotaxbot` → owner's private chat. Paged by the ops agent fleet (`docs/ops/agents.md`): watchdog (site/DB down), backup verifier (missing/stale backup), security sentinel (findings), incident responder (webhook diagnosis), maintenance steward (weekly summary). Sends via `ops/bin/notify-telegram.sh`; secrets in `ops/.env` (gitignored). |
| Error-burning email | Wired (2026-09) | GlitchTip Project Alert: "event happens **1 time in 1 minute** → email project team" (Project Settings → Alerts). Uptime-triggered alert deliberately OFF — HetrixTools owns uptime, no double-alerting. Configured in the GlitchTip UI, not in code. |

**Design rule:** monitoring alerts originate from HetrixTools'/GlitchTip's servers — they still arrive if *our* email transport (Resend/SMTP) is the thing that's broken.

### Proving the alerts fire (do after any DSN/monitor change)

1. Temporary HetrixTools monitor pointed at a known-404 URL → alert email must arrive → delete it (or use Contact Lists → "Send test notification").
2. Fire a test event at the GlitchTip DSN (Sentry envelope POST) → event appears in Issues → alert email must arrive.
3. Record the date of each successful re-test here:
   - Endpoints verified live in production 2026-09-23: `/api/health` → `{"status":"ok"}`, `/api/v1/health` → `{"status":"ok","db":"up"}`.
   - HetrixTools: both monitors live and green, verified 2026-09-23 (Contact List = Default Contact → owner's signup email).
   - GlitchTip: DSN pair deployed to Railway 2026-09-23.
   - Alert-email delivery, end-to-end, **both channels verified 2026-09-23**: GlitchTip test envelope → Issues entry + alert email ✓; HetrixTools contact-list "Send test notification" → email ✓.

## What is deliberately NOT alerted

- **Email send failures** — recorded as `FAILED` on `EmailRecord` rows and surfaced in the UI. They are user-visible state, not infra alarms (a solo business emails < 50/day; the UI + logs suffice).
- **AI provider outages** — degraded to a deterministic offline generator (`src/server/ai/offline.ts`); the user sees no crash, and `log("warn", "ai…")` lines appear. A Sentry error-rate alert on `/api/ai` would still catch a systemic problem if you want it.