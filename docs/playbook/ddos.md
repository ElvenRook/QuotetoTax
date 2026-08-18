# DDoS & Abuse Response Playbook

Single-operator app: the owner is the only responder. This playbook covers the
three phases — before, during, after — in two deployment variants: **with
Cloudflare** (free plan, recommended at deploy time) and **without**
(bare host/VPS/other edge).

The app's built-in defences (all enabled today, free):

| Defence | Where | What it does |
|---|---|---|
| Per-route rate limits | `src/server/rate-limit.ts` | Fixed-window caps: AI 30/min, email 10/min, webhook 30/min, sign-in 5/15min per email+IP |
| Behavioural guard | `src/server/security-guard.ts` | Per-address escalation observe → throttle (429) → ban (5min→30min→2h→24h); auth-fail and AI-cost signals weighted hardest; `Retry-After` on every 429/403 |
| Bot challenge | Turnstile (optional but recommended) | Sign-in / sign-up / forgot-password gated by a server-verified Cloudflare challenge when `NEXT_PUBLIC_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY` are set |
| Proxy hardening | `src/proxy.ts` | Early rejection of oversized bodies/URLs and malformed input before it reaches app code; `x-request-id` on every request for correlation |
| Audit | `AuditEvent` table | Every blocked/failed auth and guard action is recorded: `auth.signin_blocked`, `auth.guard_blocked`, `auth.challenge_failed`, `ai.guard_blocked` |
| Budgeted AI | `src/app/api/ai/route.ts` | 30/min/user rate limit + guard escalation — a flood of AI calls costs nothing when unconfigured (offline starter) and is capped when configured |

## Before an attack (preparation)

1. **Enable Turnstile** (5 minutes, free, no Cloudflare account upgrade needed):
   create a widget at <https://dash.cloudflare.com> → Turnstile → copy site key
   and secret into `.env` (`NEXT_PUBLIC_TURNSTILE_SITE_KEY`,
   `TURNSTILE_SECRET_KEY`), restart the app. The sign-in/sign-up/forgot forms
   now challenge bots.
2. **Have a rollback path:** keep the last known-good build/commit tagged; know
   how to stop and restart the app (stop the process, swap `.env`, restart).
3. **Know the host's protection options** (only if deploying on a host):
   - **With Cloudflare (recommended):** proxy DNS through Cloudflare free plan —
     free DDoS absorption, edge rate limiting (rules), and the "Under Attack"
     mode switch. Zero config needed for day-0 protection.
   - **Without:** rely on app-level defences; accept that a very large L3/L4
     flood can saturate a single small VM regardless of app code.
4. **Set up alerting:** the cheapest working path is Sentry/GlitchTip email
   alerts on captured events (`SENTRY_DSN`), or a scheduled check on the
   `AuditEvent` table. Without any alerting, an attack is only noticed when a
   user reports it — plan for that.
5. **Keep secrets short-lived:** `BETTER_AUTH_SECRET` and Gmail app password
   rotatable in minutes; document where they live.

## During an attack (contain)

### Step 0 — Confirm it's an attack, not a bug

- App slow or 429s everywhere? Look at logs for `429` clusters, one IP across
  many routes, or a spike of `auth.signin_failed` / `auth.guard_blocked`.
- One user affected vs everyone? Everyone = availability issue (network/edge),
  one account = targeted brute force (contain: the sign-in lockout + guard
  already handle it; watch for follow-up).
- Check `AuditEvent` for `auth.guard_blocked` — the guard naming the source
  address pattern.

### With Cloudflare

1. **Flip on "Under Attack" mode** (Security → Settings → Security Level →
   Under Attack, or a WAF rule). All visitors get a managed challenge; the
   app only sees human traffic. This is the single highest-leverage action.
2. If a single IP/ASN drives the flood: WAF rule → block (or rate-limit at the
   edge) that source.
3. If the flood targets a specific path (`/api/ai`, `/api/auth`): add an edge
   rate-limit rule for that path (e.g. 100 req/min/IP) — the app's own guards
   remain as a second layer.
4. If the attack persists at the network layer (volumetric), Cloudflare's free
   plan absorbs most L3/L4 floods automatically; for L7 floods the WAF rules
   above are the lever.

### Without Cloudflare

1. **Stop what you can:** the behavioural guard and rate limits are already
   shedding load. If the app is CPU-bound, further 429 work still costs CPU —
   if saturated, stop the app (a 503 from the host is cheaper than a crash
   loop).
2. **Raise the bar with Turnstile** if not yet enabled — every auth form
   becomes a challenge, which neutralises bot-driven account floods.
3. **Block at the OS/firewall:** `firewall-cmd`/`ufw`/host firewall rule
   dropping the offending IPs (from `x-request-id` logs / host access logs).
4. **Reduce attack surface:** temporarily disable anything public and
   non-essential; the webhook (`/api/email/webhook`) can be skipped by
   stopping email processing if spam floods it.

## After an attack (recover + learn)

1. **Verify integrity:** confirm `AuditEvent` shows the expected blocked
   actions; check for successful sign-ins from unknown IPs during the window
   (`auth.signin_success` + `auth.signin_failed` rows). If anything is
   suspicious: rotate `BETTER_AUTH_SECRET` (kills all sessions), revoke
   sessions, rotate the Gmail app password.
2. **Check the damage surface:** email (spam from the account?), AI quota
   (configured provider burn), storage/DB writes. `AiGeneration` rows show
   every AI call; `EmailRecord` rows show every email.
3. **Restore normal posture:** turn "Under Attack" off (or demote the WAF
   rule to challenge), re-enable any disabled routes, confirm normal
   sign-in/email/AI flows.
4. **Tune the defences:** the guard thresholds (`THROTTLE_HITS`, `BAN_HITS`,
   durations) live at the top of `src/server/security-guard.ts`. If a legit
   user was caught in a ban, raise thresholds; if the attack slipped through,
   lower them. Every in-memory counter resets on redeploy — a restart is a
   legitimate recovery move.
5. **Update this playbook + SECURITY.md** with what happened, what worked,
   what didn't — keep both documents truthful.

## Tabletop checklist (quarterly, ~15 minutes)

- [ ] Turnstile enabled with real keys and the challenge visible on the
      sign-in page (screenshot).
- [ ] I know how to enable Cloudflare "Under Attack" mode (if using CF) in
      under 30 seconds.
- [ ] I know the firewall command to block an IP on my host (if no CF).
- [ ] I know where `BETTER_AUTH_SECRET` and the Gmail app password live and
      how to rotate each in under 5 minutes.
- [ ] I can find the offending IPs in logs within 5 minutes
      (`x-request-id` + `AuditEvent`).
- [ ] I know the rollback/restart procedure (stop, swap `.env`, restart).
- [ ] Someone reports "the site is down" — I have a first message drafted
      that asks for: what page, since when, error text vs blank page.

## Monitoring signal cheat-sheet

| Signal | Meaning |
|---|---|
| Many `auth.signin_blocked` rows | Brute-force attempt on an account — guard + lockout are working; verify no `signin_success` follows from the same IP |
| `auth.guard_blocked` clusters | Escalation ladder fired (429/403) — check `metadata.level` (throttle vs ban) and `ip` |
| `auth.challenge_failed` | Turnstile token rejected — scripted/bot traffic bypassing the widget |
| 429s with `Retry-After` headers | Rate limiter or guard shedding load — expected under attack, wrong if steady-state |
| `ai.guard_blocked` | AI-cost protection firing — an account hammering `/api/ai` |
| High 5xx + empty `AuditEvent` | App saturated before handlers ran (network/edge/CPU) — the app never saw the requests |
