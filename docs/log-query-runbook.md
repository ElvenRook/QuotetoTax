# Log Query Runbook

How to actually find things in the logs — by request, by user, by time
(SOC 2 **CC7.1**; supports `docs/escalation-matrix.md` and incident triage).

- **Status:** drafted 2026-11-21
- **Companions:** `docs/log-retention-policy.md` (how long each class survives),
  `SECURITY.md` incident runbook (what to do once you've found it),
  `docs/playbook/alerting.md` (what alerts you in the first place)

---

## 1. The four places evidence lives

| # | Store | Contains | Query it with |
|---|---|---|---|
| 1 | **Structured JSON logs** (`src/lib/log.ts`) | One JSON object per line: `ts`, `level`, `context`, plus fields (`requestId`, `error`, `status`, …) | `grep` / Coolify log viewer on the host |
| 2 | **GlitchTip** | Server + client errors, stack traces, with `requestId` | GlitchTip search UI |
| 3 | **`AuditEvent`** (Postgres) | Who did what: `action`, `userId`, `businessId`, `organizationId`, `ip`, `metadataJson`, `createdAt` | `/settings/audit` UI, or SQL |
| 4 | **HTTP response header** `x-request-id` | The correlation id — returned on **every** response, including errors | The client/browser, or the user's screenshot |

**The join key is `requestId`.** `src/proxy.ts` mints `x-request-id` per request
and echoes it on the response; `handleApiError` (`src/server/api-utils.ts`)
reads it back and stamps it onto every error log line and every GlitchTip
event. One id ties a browser error, a server log line and an audit row together.

---

## 2. Recipe: "a user reported an error at 14:03"

1. **Get an id.** Ask for the `x-request-id` — it is on the error page, in the
   browser devtools Network tab, or in the response headers. If the user has
   nothing, note the exact minute instead.
2. **Find the log line** (host):

   ```sh
   # by request id
   docker logs <app> 2>&1 | grep '"requestId":"<id>"'

   # by time window (JSON field `ts` is ISO-8601 UTC)
   docker logs <app> 2>&1 | grep '"ts":"2026-11-21T14:03'
   ```
   Local dev prints the same JSON lines to the terminal running `npm run dev`.
3. **Open it in GlitchTip** — search the same `requestId`; the event carries the
   stack trace and the browser context.
4. **Check `AuditEvent`** for the same minute and user (§4).
5. **Correlate:** if the log says `api.prisma_error` with code `P2002`, the
   audit row for that action tells you *which* record collided.

---

## 3. Recipe: security patterns worth alerting on

These `context` values are the security-relevant ones (`src/server/audit.ts`):

| `context` / `action` | Meaning | Severity cue |
|---|---|---|
| `auth.signin_failed` | Wrong password or second factor | SEV-3 unless clustered |
| `auth.signin_blocked` | Account lockout / limiter | SEV-3, watch for spread across accounts |
| `auth.mfa_blocked` | A guarded page/API rejected a session that has not completed the mandatory second factor | SEV-3 — can be a stale tab, but a burst means probing |
| `auth.mfa_verified` | Challenge completed (`totp` / `backup_code` / `passkey`) | informational; correlate with sign-ins |
| `auth.mfa_reset` | Operator cleared a user's TOTP factor (`npm run auth:reset-mfa`) | SEV-2 if unexpected — verify with the user |
| `security.rate_limited` | Rate limit rejection (persisted via `security.rate_limited` audit action; surfaced via `/api/security`) | SEV-2 if volume |
| `auth.guard_blocked` | Behavioural guard throttled/banned an address | SEV-2 if volume |
| `guard.escalate` | Guard moved observe → throttle → ban | SEV-2 signal |
| `ai.guard_blocked` | AI route guard | SEV-3 |
| `audit.write_failed` | **An audit row could not be written** — treat as a control failure, not noise | SEV-2 |
| `api.unhandled_error` / `api.prisma_error` | 5xx | SEV-2 if sustained |

```sh
# failed sign-ins in a window
docker logs <app> 2>&1 | grep '"context":"auth.signin_failed"' | grep '"ts":"2026-11-21T14:0'
# guard activity
docker logs <app> 2>&1 | grep -E '"context":"(auth|ai)\.guard_blocked"|"context":"guard\.escalate"'
```

> **Known gap:** there is no automated *auth-pattern* alert rule yet — GlitchTip
> covers error bursts, HetrixTools covers uptime, but "sign-in failures spiking"
> is not wired. Tracked in `docs/soc2-implementation-roadmap.md` #9.

---

## 4. Querying `AuditEvent`

**In-app (preferred):** `/settings/audit` — filter by action, user and time.
The Auth filter **includes null-tenant rows** (`organizationId IS NULL`), which
is where pre-auth events (`auth.*`), guard blocks and system events live since
migration `20260923090000`. Excluding them hides exactly the rows an incident
needs.

**API:** `GET /api/audit` (same filters, session-authenticated).

**SQL** (via `psql`, `DATABASE_URL` from `.env`):

```sql
-- one user's activity in a window
SELECT "createdAt", action, "ip", "metadataJson"
FROM "AuditEvent"
WHERE "userId" = '<userId>'
  AND "createdAt" >= '2026-11-21T00:00:00Z'
  AND "createdAt" <  '2026-11-22T00:00:00Z'
ORDER BY "createdAt" DESC;

-- every pre-auth / guard event (null tenancy) — the incident view
SELECT "createdAt", action, ip, "metadataJson"
FROM "AuditEvent"
WHERE "organizationId" IS NULL
  AND "createdAt" >= now() - interval '24 hours'
ORDER BY "createdAt" DESC;

-- brute-force sweep: failed sign-ins grouped by IP
SELECT ip, count(*) AS failures, max("createdAt") AS last_seen
FROM "AuditEvent"
WHERE action IN ('auth.signin_failed', 'auth.signin_blocked')
  AND "createdAt" >= now() - interval '1 hour'
GROUP BY ip
ORDER BY failures DESC;
```

`metadataJson` holds no PII by convention (`SECURITY.md`) — but `ip` does, so
treat exports as personal data under `docs/log-retention-policy.md`.

> **Timing caveat:** audits are written through `writeAudit` and flushed by
> `flushAudits()`; a row may land **shortly after** the event. If a query comes
> back empty immediately after an incident, re-check after a flush rather than
> concluding nothing happened. A write failure is itself logged as
> `audit.write_failed`.

---

## 5. Querying GlitchTip

- Search by the `requestId`, or filter by time + `level:error`.
- Server-side events come from `captureServerError` (`src/server/error-reporting.ts`);
  browser events from `src/lib/client-error-monitor.ts` — both carry `requestId`.
- **Free tier = 1,000 events/month.** At quota, GlitchTip *throttles*, so a
  quiet dashboard is not evidence of a quiet system — cross-check with §4.
- Alerts originate from GlitchTip's servers, so they still arrive if our email
  transport is down (`docs/playbook/alerting.md`).

---

## 6. What does **not** exist yet

| Gap | Impact |
|---|---|
| Centralised log aggregation | Logs are per-host greps, not a searchable store; fine at one instance, painful at scale |
| Auth-pattern alerting | Sign-in spikes are found by reading, not by paging |
| Log retention enforcement | Nothing rotates or expires logs yet — `docs/log-retention-policy.md` §4 |
| Rate-limit rejection persistence | 429s are not written to `AuditEvent`, so a rate-limit storm leaves no audit trail (roadmap #10, step 2) |
