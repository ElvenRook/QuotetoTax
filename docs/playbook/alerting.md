# Alerting Playbook

How this app tells you something is broken, and what to wire up so it pings you instead of silently failing.

## Current state (2026-09)

| Channel | Status | What it covers |
|---------|--------|----------------|
| Sentry (optional) | Wired, requires `SENTRY_DSN` + `NEXT_PUBLIC_SENTRY_DSN` in Railway | Server errors (`captureServerError`), client API errors (`client-error-monitor`), unhandled exceptions. Works with GlitchTip too. **Out-of-band alerting:** free-tier Sentry project with a "first seen issue → email" rule. |
| Structured logs | Wired | JSON lines with `x-request-id` correlation — greppable but no paging. |
| `/api/health` | Wired | Liveness probe — 200 `{"status":"ok"}`. **Deploy healthcheck** (Railway) — intentionally no DB check so cold Neon connects can't kill a rollout. |
| `/api/v1/health` | Wired | **Deep readiness** — runs `SELECT 1`; 200 `{"status":"ok","db":"up"}` / 503 `{"status":"degraded","db":"down"}`. Target of the external uptime monitor only — **never** point the deploy healthcheck here. |
| Outside-in uptime (HetrixTools free) | Wired (2026-09) | Two 1-minute monitors: `/api/health` (process crashed) and `/api/v1/health` (DB down). Email alerts to the owner. Free-forever tier: 15 monitors, multi-location, no activity requirement. |
| Error-burning email | Wired (2026-09) | Sentry free plan (5k events/mo): alert rule "first seen issue of each → email". Configured in the Sentry project UI, not in code. |

**Design rule:** monitoring alerts originate from HetrixTools'/Sentry's servers — they still arrive if *our* email transport (Resend/SMTP) is the thing that's broken.

### Proving the alerts fire (do after any DSN/monitor change)

1. Temporary HetrixTools monitor pointed at a known-404 URL → alert email must arrive → delete it.
2. Sentry → Alerts → rule → "Send test notification" → email must arrive.
3. Record the date of each successful re-test here:
   - Endpoints verified live in production 2026-09-23: `/api/health` → `{"status":"ok"}`, `/api/v1/health` → `{"status":"ok","db":"up"}`.
   - Alert-email tests (HetrixTools 404 monitor + Sentry test notification): _pending account setup._

## What is deliberately NOT alerted

- **Email send failures** — recorded as `FAILED` on `EmailRecord` rows and surfaced in the UI. They are user-visible state, not infra alarms (a solo business emails < 50/day; the UI + logs suffice).
- **AI provider outages** — degraded to a deterministic offline generator (`src/server/ai/offline.ts`); the user sees no crash, and `log("warn", "ai…")` lines appear. A Sentry error-rate alert on `/api/ai` would still catch a systemic problem if you want it.