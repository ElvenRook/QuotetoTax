# Alerting Playbook

How this app tells you something is broken, and what to wire up so it pings you instead of silently failing.

## Current state (2026-08)

| Channel | Status | What it covers |
|---------|--------|----------------|
| Sentry (optional) | Wired, requires `SENTRY_DSN` + `NEXT_PUBLIC_SENTRY_DSN` | Server errors (`captureServerError`), client API errors (`client-error-monitor`), unhandled exceptions. Works with GlitchTip too. |
| Structured logs | Wired | JSON lines with `x-request-id` correlation — greppable but no paging. |
| `/api/health` | Wired | Liveness/readiness probe — 200 `{"status":"ok","db":"up"}` or 503. Uptime monitors can hit it. |
| Out-of-band alerting | **Missing** | No webhook/email/pager is configured anywhere today. |

## Recommended setup (10 minutes)

1. **Sentry alerts** — in your Sentry/GlitchTip project: create an alert rule on "New issue" with a weekly digest, and a second rule for "Error rate > 10%" over 30 minutes. Deliver via email or the project's Slack webhook. This covers crashes and API 5xx spikes.
2. **Uptime check** — any uptime service (UptimeRobot free tier, Better Uptime, Healthchecks.io):
   - URL: `https://<your-domain>/api/health`
   - Expected status: 200 (Healthchecks.io supports success-criteria; UptimeRobot just needs 2xx)
   - Interval: 5 min. This covers the box being down and the DB being unreachable (503 → flagged).
   - Optionally point a second check at `/auth/sign-in` with a keyword assert to catch the app serving 500s while still alive.
3. **Guard escalation awareness** — the behavioural guard (`src/server/security-guard.ts`) exposes `guardStats()` for introspection. If you deploy a monitoring agent, poll it periodically to catch bot-attack ladders in progress; the DDoS playbook (`ddos.md`) covers the response.

## What is deliberately NOT alerted

- **Email send failures** — recorded as `FAILED` on `EmailRecord` rows and surfaced in the UI. They are user-visible state, not infra alarms (a solo business emails < 50/day; the UI + logs suffice).
- **AI provider outages** — degraded to a deterministic offline generator (`src/server/ai/offline.ts`); the user sees no crash, and `log("warn", "ai…")` lines appear. A Sentry error-rate alert on `/api/ai` would still catch a systemic problem if you want it.