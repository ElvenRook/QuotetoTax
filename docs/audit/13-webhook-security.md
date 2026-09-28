# Section 13 — Webhook Security (QuotetoTax)

> Per `docs/Master Security Audit.md` **§13 "Webhook Security"** (lines 542–563; requested as "§12" in conversation — the file-upload audit holds slot 12), findings format §30, false-positive control §29/§31. Method: full inventory sweep of every inbound webhook surface (Stripe Connect `/api/stripe/webhook`, generic `/api/email/webhook`, provider-specific `/api/email/webhook/resend`, `/api/cron/sweep` — a secret-gated public writer) and the outbound webhook system (`src/server/webhooks.ts` + `/api/webhooks[...]` CRUD), plus the shared primitives (`handleStripeWebhook` dedup, `handleEmailWebhook`, `secretsEqual`, `WEBHOOK_EVENTS`, `findBusinessFromEvent`). Static analysis plus unit-level regression tests only. Execution safety gate §0 observed: **no production HTTP requests, no config or secret changes, no secret values printed** — live signature-forgery probes against live endpoints marked *Not Executed — Production Safety Restriction*. Collected 2026-09-24 at `main` (clean tree, after §12 = `53d2ca6`). Suite baseline at collection **1612/124 green**; final **1633/128 green**. **Fixes approved by user ("Full pass incl. rotate endpoint (Recommended)" then "AND FIX wh-04, CONTINUE") — WH-01…WH-04 Fixed; WH-05/WH-06 documented as deferred hardening.** Follow-up hardening pass **F-1…F-6 (2026-09-28, see Addendum)**: Svix/Standard-Webhooks signatures on both email webhook routes, Postgres-backed durable dedup, 15 s processing timeouts, schema-validation 400s, Stripe envelope validation.

Covers §13's checklist: cryptographic signature validation, raw-body signature verification, timestamp/replay protection, secret management, event authenticity, event-type validation, idempotency, duplicate-event handling, ordering assumptions, authorisation of state changes, safe retry behaviour, logging without exposing secrets — with §13's explicit focus on **billing/payment webhooks** (Stripe Connect checkout/invoice/refund flows) and its closing rule *never trust a webhook merely because it originates from a known URL or provider*. Builds on §5 (**A-…**), §7 (**M-…**, incl. M-07 pre-fix), §9 (**AP-…**, incl. AP-01/AP-06 SSRF), §10 (**IV-…**), §11 (**BS-…**, incl. A-09 single-instance memory) — cross-referenced, not re-proven.

## Findings register

| ID | Severity | Finding | Affected area | Status | Exploitability | Impact |
|---|---|---|---|---|---|---|
| WH-01 | Medium | Stripe event-id dedup marked an event seen **before** processing — a transient handler failure was swallowed as "Duplicate … skipping" for the whole 1h TTL, silently dropping payments/refunds and defeating Stripe's at-least-once retry | `src/server/stripe/webhooks.ts:86-103` | **Fixed** | Not attacker-triggered directly; any transient DB/network error during delivery converted into permanent data loss (paid invoice never recorded) | Dropped payment events for up to 1h; `charge.refunded` losses were unrecoverable by retry |
| WH-02 | Low | `POST /api/stripe/webhook?businessId=…` accepted a caller-supplied tenant that bypassed signed-event tenant resolution (`findBusinessFromEvent`) and metadata injection (vestige of M-07) | `src/app/api/stripe/webhook/route.ts` | **Fixed** | Anyone who can reach the endpoint *with a valid signature* (i.e. anyone, since Stripe signs what it sends — the param was never signed); post-fix: no effect at all | Cross-tenant event routing/injection if a future code path honoured the param; signature-verified events already constrained blast radius |
| WH-03 | Low | `/api/cron/sweep` (secret-gated writer that mutates overdue invoices) had **no per-IP rate limit** — every other public webhook route had one | `src/app/api/cron/sweep/route.ts` | **Fixed** | Unauthenticated (no valid secret needed to *reach* the secret check) — unbounded 401-scanning/DoS amplification | Secret brute-force attempts + repeated sweep work per request; inconsistent with the webhook rate-limit posture |
| WH-04 | Info | Outbound webhook HMAC signing secret had **no rotation path** — rotation meant editing the DB by hand while consumers kept verifying with the old value | `src/server/webhooks.ts` + `/api/webhooks/[id]` | **Fixed** | n/a (missing capability) | Compromised/exposed signing secret could not be invalidated without manual DB surgery and consumer downtime |
| WH-05 | Info | Outbound deliveries do not carry an **HTTP-level signed timestamp header** — the HMAC covers the payload (which embeds `timestamp` + a random payload id) but `X-`-headers themselves are unsigned | `src/server/webhooks.ts:446-451` (`deliverWebhook`) | **Deferred (documented)** | Receiver-side concern; app is the sender | Replay-detection burden sits entirely inside the signed payload; receivers must not trust unsigned headers |
| WH-06 | Info | Dedup cache, rate-limit buckets and in-flight state are **in-memory, single-instance** — restart wipes replay windows; horizontal scaling multiplies limits | `src/server/rate-limit.ts`, `src/server/security-guard.ts` (dedup migrated to Postgres — see Addendum F-4) | **Partially Fixed (2026-09-28):** inbound-webhook dedup is now durable (`ProcessedWebhookEvent`); rate limits + guard ladder remain in-memory — A-09/BS carry | Operational | Replay window for webhook dedup is now durable; rate-limit counters still reset per instance/restart |

---

### [Medium] Dedup marked events seen before processing (WH-01)

Status: **Fixed** (2026-09-24). Applied: `handleStripeWebhook` (`src/server/stripe/webhooks.ts:86-103`) now wraps `dispatchByType(event)` in `try/catch`; on any throw the seen-mark is rolled back (`seenEvents.delete(event.id)`, `:100`) and the error **rethrown** so the route's `handleApiError` returns 500 and Stripe retries. The event-type switch moved into a new `dispatchByType` helper (`:105`) so the dedup guard stays around the whole processing unit. Regression: `tests/unit/stripe-webhook-idempotency.test.ts` → "WH-01: transient failures must not poison the dedup cache".

Risk:
Stripe delivers **at-least-once** and retries on 5xx. Pre-fix the dedup guard ran `isDuplicateEvent(event.id)` → mark-seen → process as a `Promise` chain where a rejection propagated to the route (correct, 500), **but the seen-mark stayed**. The retry — same event id, seconds/minutes later — hit `Duplicate event … skipping` (`:94`) and returned 200. Nothing retried again. For the entire 1h dedup TTL, that `checkout.session.completed` / `charge.refunded` / `payment_intent.*` event was permanently lost: an invoice stayed "unpaid" despite a captured payment, or a refund credit never landed.

Affected Area:
- `src/server/stripe/webhooks.ts:86-103` — guard + rollback; `:105+` `dispatchByType` split
- `:24` — 1h TTL sweep (`EVENT_TTL_MS`) unchanged
- Route propagation: `src/app/api/stripe/webhook/route.ts` — `handleApiError` → 500 → Stripe retry (unchanged)

Evidence:
- Post-fix source (quoted above): `try { return await dispatchByType(event); } catch (e) { seenEvents.delete(event.id); throw e; }`.
- Regression test: first `handleStripeWebhook(event)` with `invoicePayment.create` rejecting `new Error("connection reset")` → rejects; **retry with the same event id** must *not* return `"Duplicate"` and must reach `"Payment recorded"`. Pre-fix the retry returned the duplicate short-circuit.
- Verified error path: a generic throw from the handler reaches `handleApiError`, which returns **500** (via `captureServerError` + `jsonError`) — Stripe's retry contract is satisfied; the bug was never the status code, only the poisoned dedup entry.

Attack Scenario:
Not a hostile trigger — an opportunistic failure: DB connection blip, deploy restart mid-processing, transient Prisma timeout during delivery of a high-value `checkout.session.completed`. The first delivery 500s (Stripe will retry), the retry gets 200 "Duplicate", the invoice stays open, the customer's payment is captured. For `charge.refunded` the refund-credit write is lost the same way — and because `handleChargeRefunded` uses a refund-marker guard (`:349-351`), even manual re-delivery later wouldn't double-apply, but nothing re-delivers within the TTL anyway.

Impact:
Silent financial data loss (unrecorded payments/refunds) detectable only by reconciling Stripe against invoices — Medium per §29 (payment/billing correctness; the failure mode is a lost *retry*, which is exactly what §13's "safe retry behaviour" item guards).

Reproduction / Test:
Live forced transient failure: **Not Executed — Production Safety Restriction**. Safe regression: `tests/unit/stripe-webhook-idempotency.test.ts` → "WH-01" block (same event id, first attempt throws, retry must process).

Root Cause:
The dedup mark was placed as a pre-optimisation ("seen → skip") without an accompanying rollback on failure — treating the event-id set as a *processed* set when it was actually an *in-flight* set.

Recommended Fix (applied):
Process inside `try/catch`, delete the seen-mark on throw, rethrow. (Alternative — mark-seen only after success — would open a double-processing window for concurrent duplicate deliveries; rollback-on-throw preserves both properties.)

Regression Test:
`tests/unit/stripe-webhook-idempotency.test.ts` — WH-01 block (asserts rejection on attempt 1 and successful `"Payment recorded"` on retry of the same id).

Verification:
`npx vitest run tests/unit/stripe-webhook-idempotency.test.ts` — green; full suite 1633/128.

---

### [Low] Query parameter could pre-empt signed tenant resolution (WH-02)

Status: **Fixed** (2026-09-24). Applied: `POST /api/stripe/webhook` no longer reads `searchParams` at all. The flow is: raw body (`:28`) → missing-sig 400 (`:30-32`) → `verifyStripeWebhook(body, signature)` (`:35`, fail-closed 401) → **always** `findBusinessFromEvent(event)` (`:42`) → 200 `handled:false` + warn when no business (`:43-49`) → **always** inject `meta.businessId = resolvedBusinessId` into the *signed* event's metadata (`:51-55`) → `dispatchByType`. `verifyStripeWebhook` dropped its unused `_businessId` parameter (the comment now records that the tenant comes from the signed event). Regression: `tests/unit/stripe-webhook-route.test.ts`.

Risk:
The pre-fix route branch began with `const businessId = sp.get("businessId") ?? (await findBusinessFromEvent(event))` — a query parameter short-circuited tenant resolution and metadata injection for signature-verified events. Any consumer (or attacker who *can* sign, or any misconfigured intermediary replaying signed bodies) could aim an event at an arbitrary tenant by appending `?businessId=`, and the downstream handlers would have trusted the injected `metadata.businessId`. M-07 (§7) removed the same pattern from other call sites; this route was the vestige.

Affected Area:
- `src/app/api/stripe/webhook/route.ts` — no query-string access anywhere (JSDoc records WH-02/M-07)
- `src/server/stripe/webhooks.ts:37-44` — `verifyStripeWebhook(body, signature)` signature changed; `:61-80` `findBusinessFromEvent` (Stripe account id → businessSettings lookup, legacy metadata fallback)
- `tests/unit/stripe.test.ts` — four call sites updated

Evidence:
- `grep -n "searchParams\|businessId" src/app/api/stripe/webhook/route.ts` → only the signed-resolution path (`findBusinessFromEvent` → `meta.businessId = resolvedBusinessId`).
- Regression test: `POST ...?businessId=biz-attacker` with `constructEvent` returning `account: "acct_123"` and a spy on `businessSettings.findFirst` → called with `{ where: { stripeAccountId: "acct_123" } }`, and `eventObj.data.object.metadata.businessId === "biz-resolved"` — the attacker-supplied id is never read, never compared, never used.

Attack Scenario:
Pre-fix: replay a Stripe-signed event body (or any locally signed event) against `/api/stripe/webhook?businessId=<victim>` — tenant resolution and metadata injection follow the attacker's id for that delivery. Post-fix: the parameter doesn't exist as far as the code is concerned; tenant = f(signed event) only.

Impact:
Cross-tenant event routing — Low per §29 (precondition: possession of a valid signature, which for Stripe means platform-webhook access; but no *new* trust boundary should ever hang off an unsigned query string, especially after M-07 cleaned the rest).

Reproduction / Test:
Safe regression: `tests/unit/stripe-webhook-route.test.ts` — "ignores a caller-supplied ?businessId and resolves the tenant from the signed event" + the 400/401 fail-closed cases + no-business 200 case.

Root Cause:
Iterative fix drift: M-07 removed parameter-driven tenant selection where it was exploitable, but this route kept `?? findBusinessFromEvent(event)` as a fallback chain instead of making signed resolution the only path.

Recommended Fix (applied):
Delete the query-string read entirely; tenant resolution and metadata injection are unconditional and derived from the verified event.

Regression Test:
`tests/unit/stripe-webhook-route.test.ts` (4 tests: 400 missing sig, 401 bad sig, param-ignored, no-business 200).

Verification:
Full suite green; `tests/unit/stripe.test.ts` updated call sites green.

---

### [Low] Cron sweep endpoint had no rate limit (WH-03)

Status: **Fixed** (2026-09-24). Applied: `src/app/api/cron/sweep/route.ts:26` — `rateLimitHeaders(\`cron-sweep:${getClientIp(req) ?? "anon"}\`, { limit: 10, windowMs: 60_000 })` now runs **before** the secret read/check. Over-limit callers get 429 + `Retry-After` without touching secret comparison. Fail-closed behaviour (503 unconfigured secret, 401 mismatch) unchanged. Regression: `tests/unit/cron-sweep.test.ts`.

Risk:
`GET /api/cron/sweep` is unauthenticated up to the secret comparison and performs real work (overdue-invoice sweep) on success. Pre-fix, an unbounded caller could brute-force `x-cron-secret`/Bearer values or hammer the endpoint with 401-scans at line rate — inconsistent with every other public webhook route (Stripe 120/min, generic email 20/min, resend 60/min, CRUD 5/min).

Affected Area:
- `src/app/api/cron/sweep/route.ts:5,26` — import + per-IP bucket keyed on rightmost `x-forwarded-for`/`x-real-ip` via `getClientIp`
- `src/server/rate-limit.ts` — `rateLimitHeaders` (returns 429 response when over, `null` otherwise); `getClientIp`

Evidence:
- Post-fix source: limit check precedes `env.cronSecret` read (line order 26 → 30+).
- Regression test: 10 wrong-secret attempts → 401 each (bucket at limit), **11th attempt → 429 with `Retry-After`, `sweepAllBusinesses` never called**; distinct IPs get distinct buckets; correct secret still sweeps (200 + `swept`); unset secret → 503; wrong secret → 401 (both fail-closed, verified in the same file).

Attack Scenario:
Unauthenticated flood or secret-guessing loop against `/api/cron/sweep`. Pre-fix: each request runs secret comparison + (on guess) a full sweep; no throttle. Post-fix: 10 req/min/IP then 429.

Impact:
DoS amplification and brute-force surface on a state-mutating endpoint — Low per §29 (secret itself remained enforced; this closes the *cost-per-try* asymmetry).

Reproduction / Test:
Safe regression: `tests/unit/cron-sweep.test.ts` (503/401/200/429 matrix + Bearer variant).

Root Cause:
The route was added as an ops endpoint after the webhook rate-limit conventions were established and never retrofitted.

Recommended Fix (applied):
Same `rateLimitHeaders` pattern as its sibling routes, keyed per caller IP, placed before the secret check so throttling costs no secret comparisons.

Regression Test:
`tests/unit/cron-sweep.test.ts`.

Verification:
Full suite green (file included).

---

### [Info] No rotation path for the outbound webhook signing secret (WH-04)

Status: **Fixed** (2026-09-24). Applied: (a) DAO `rotateWebhookSecret(businessId, id)` in `src/server/webhooks.ts:356-362` — org-scoped `findFirst` (404 `Webhook subscription not found` when absent, `:358`), `randomBytes(32).toString("hex")` (64 hex chars), `update`, `log("info","webhook.secret_rotated", { webhookId, businessId })` (id/business only — no secret). (b) New route `POST /api/webhooks/[id]/rotate/route.ts` — `requireOrg()` + `authorizeOrg(org, "settings:update")` (same permission as PATCH/DELETE), rate limit `webhook:${org.memberId}` 5/min (shared with the other webhook mutations), `writeAudit` action `webhook.secret_rotated` with `{ entity: "WebhookSubscription", entityId }`, returns `{ id, secret }` **once** via `jsonOk`. Regression: `tests/unit/webhook-rotate.test.ts`.

Risk:
Outbound HMAC secrets lived in `WebhookSubscription.secret` with read (GET `[id]`) and create paths but no rotation primitive. Exposing/rotating required a raw DB update while consumers verified against the old value — no audit trail, no rate limit, no single helper to swap + notify.

Affected Area:
- `src/server/webhooks.ts:356-362` — `rotateWebhookSecret` (next to `getWebhookSecret`)
- `src/app/api/webhooks/[id]/rotate/route.ts` — new endpoint (40 lines; `settings:update`, 5/min, audited)
- Deliveries continue with the new secret immediately (`signPayload` reads the current row value at send time)

Evidence:
- DAO test: returns `/^[0-9a-f]{64}$/`, differs from old secret, `update` called with `{ where: { id }, data: { secret } }`; non-member business → 404, no update.
- Route test: 200 with fresh hex secret; `authorizeOrg(orgCtx, "settings:update")` asserted; `writeAudit` called with `action: "webhook.secret_rotated"` + metadata; `update` called exactly once.

Attack Scenario:
n/a — a missing defensive capability (Info per §29): without rotation, an accidentally committed/leaked secret (e.g. pasted into a consumer's repo) stayed valid forever.

Impact:
Inability to invalidate a compromised signing secret without downtime/manual surgery — Info (capability gap, now closed).

Reproduction / Test:
Safe regression: `tests/unit/webhook-rotate.test.ts` (DAO 200/404 + route authz/audit/shape). Live rotation on a real consumer: **Not Executed — Production Safety Restriction**.

Root Cause:
The webhook CRUD surface was built with create/read/update-url/delete but the secret was treated as immutable.

Recommended Fix (applied):
Dedicated rotate helper + endpoint, sharing the existing permission (`settings:update`), rate-limit bucket (`webhook:<memberId>`) and audit conventions; secret returned exactly once in the response.

Regression Test:
`tests/unit/webhook-rotate.test.ts`.

Verification:
Full suite green; lint/typecheck clean.

---

### [Info] Outbound deliveries carry no HTTP-level signed timestamp header (WH-05)

Status: **Deferred (documented)** — operator decision. What exists: `deliverWebhook` (`src/server/webhooks.ts:451`) signs the JSON payload with HMAC-SHA256 over the **raw payload body**; the payload embeds `timestamp` and a random payload id *inside the signed material*, so a receiver that parses-then-verifies gets replay protection + uniqueness from the body itself. What's missing: an `X-Signature`-adjacent `X-…-Timestamp` **header** signature (the Tink/Stripe-style `t=…,v1=…` envelope), which would let receivers reject stale replays without JSON-parsing first.

Risk:
A receiver that only checks `X-QTT-Signature` HMAC but ignores payload `timestamp` will accept a replayed (validly signed) delivery; a receiver that trusts *unsigned* headers for ordering/idempotency decisions is fully exposed. The app cannot fix receiver behaviour unilaterally.

Affected Area:
- `src/server/webhooks.ts:446-451` — `deliverWebhook(sub.url, payload, signature, delivery.id)` (headers sent today: signature header over raw payload only)
- Consumer-side guidance: none documented yet

Evidence:
- Payload construction includes `timestamp` inside the signed JSON; signature header verification is body-based.
- Grep: no `Timestamp`-signed header emitted.

Attack Scenario:
Network/queue replay of a previously delivered POST to the consumer's URL — consumer-side defence depends entirely on it parsing `payload.timestamp` itself.

Impact:
Replay-detection burden split between sender design and receiver diligence — Info per §29 (payload does bind time+uniqueness; the header envelope is defence-in-depth for receivers).

Recommended Fix (deferred):
Emit a `t=<unix>,v1=<hmac(t + "." + body)>`-style timestamped signature header (or document the payload-embedded timestamp as the canonical replay defence for consumers). Changing header shape can break existing receivers → needs a versioning step.

Verification:
Documented; suite green.

---

### [Info] Single-instance in-memory dedup, rate limits and guards (WH-06)

Status: **Partially Fixed (2026-09-28)** — the dedup half moved to Postgres (Addendum F-4: `ProcessedWebhookEvent` claim/release, 30-day rows). Remaining in-memory: rate-limit buckets (`src/server/rate-limit.ts`) and behavioural guard ladder (`src/server/security-guard.ts`), both `Map`-based per process. Carry-over of §5 A-09 / §11 BS posture for those two.

Risk:
- **Restart:** replay windows and rate-limit counters reset; a burst of replayed-but-otherwise-valid Stripe events could reprocess after a deploy (mitigated: handlers are idempotent — P2002 unique constraints, payment-intent dedupe `payments.ts:31-37`, refund markers `webhooks.ts:349-351`, email forward-only guards).
- **Horizontal scale:** each instance enforces its own limit (N× effective) and its own dedup (dedup misses across instances → relies on DB-level idempotency, which the handlers do provide).

Affected Area:
- `src/server/stripe/webhooks.ts:24,93-100`, `src/server/rate-limit.ts`, `src/server/security-guard.ts`

Evidence:
- DB-level idempotency is the real cross-instance guard: `invoicePayment.findFirst({ stripePaymentIntentId })` inside `$transaction` (`payments.ts:31-37`), `P2002` catches at `webhooks.ts:175,221,281`, refund marker at `:349-351`.

Impact:
Replay/brute-force windows are per-instance and volatile — Info per §29 (correctness preserved by DB idempotency; availability/limits are the residual).

Recommended Fix (deferred):
Move dedup + limits to Redis/KV when multi-instance deployment is planned (tracked as A-09 seam).

Verification:
Documented; suite green.

---

## Verified OK (no finding)

The following §13-relevant controls were audited and hold — listed so the checklist verdicts are evidence-backed rather than assumed:

- **Raw-body signature verification (Stripe):** `const body = await req.text()` before any parsing (`stripe/webhook/route.ts:28`); `constructEvent(body, signature, …)` never sees re-serialised JSON.
- **Replay window:** Stripe's `DEFAULT_TOLERANCE: 300` s (`node_modules/stripe/cjs/Webhooks.js:15`, applied at `:23`); events outside ±300 s rejected by the library.
- **Fail-closed secrets:** Stripe route → missing sig 400 / bad sig 401 before any DB touch; `handleEmailWebhook` → unset `WEBHOOK_SECRET` 401 (`email-webhook.ts:20`); cron → unset `CRON_SECRET` 503; Resend route → `authorized()` false → 401 (`resend/route.ts:54`).
- **Constant-time secret comparison:** `secretsEqual` via `timingSafeEqual` on fixed-length buffers (`email-webhook.ts:52-60`), used by both inbound email routes.
- **Event-type allow-lists:** Stripe `switch` over allow-listed types with explicit `default → handled:false` (`stripe/webhooks.ts:108+`); outbound event names validated against `WEBHOOK_EVENTS` at create/update (`webhooks.ts:39,268,324`); email statuses gated by forward-transition rules.
- **Idempotency / duplicate handling:** `P2002`-tolerant creates (`webhooks.ts:175,221,281`), payment-intent unique dedupe inside the same transaction (`payments.ts:31-37`), refund marker (`webhooks.ts:349-351`), email DELIVERED/OPENED never regress (`email-webhook.ts:39-40`), event-id dedup with WH-01 rollback.
- **Ordering assumptions:** handlers are order-tolerant (forward-only status transitions; payment writes atomic; Connect `account.updated` last-write-wins) — no handler depends on cross-event arrival order.
- **Authorisation of state changes:** tenant scoping via `invoice.findFirst({ where: { id, businessId } })` (`payments.ts:39-41`); webhook read/rotate/mutations behind `requireOrg` + `authorizeOrg(..., "settings:read"|"settings:update")` (`webhooks/[id]/route.ts:20,38,70`, rotate route); secrets returned only to the owning org (`getWebhookSecret(org.businessId, id)`).
- **Safe retry behaviour:** handler throws → 500 (WH-01 evidence); unknown/no-business events → 200 `handled:false` so Stripe isn't retried into a storm (`route.ts:43-49`); email batches tolerate per-record skips (`handled: N` envelope).
- **Logging without exposing secrets:** `grep` of webhook modules shows structured logs carry ids/business ids/action names only (`webhook.secret_rotated` at `webhooks.ts:362`, warn at `route.ts` no-business path); no `secret`/`token`/payload logging; audit rows store `entity`/`entityId`.
- **Rate limits on every public webhook surface:** Stripe 120/min (`route.ts:25`), generic email 20/min (`email/webhook/route.ts:21`), Resend 60/min (`resend/route.ts:52`), cron 10/min/IP (WH-03), webhook CRUD+rotate 5/min per member (shared bucket).
- **SSRF on outbound targets:** `isWebhookUrlSafe` (https + public host) enforced at create/update and inside delivery (`AP-01/AP-06` §9, not re-broken here — URL field is the only caller input, signed payload is server-built).
- **Billing/payment focus (§13 instruction):** checkout sessions, payment intents, async payment results, Connect account updates and refunds all flow through the verified event only; payment writes are transaction-scoped and idempotent (evidence above).

## §13 checklist coverage

| §13 item | Verdict | Where |
|---|---|---|
| Cryptographic signature validation | ✅ | Stripe `constructEvent`; Resend + generic email **Svix/Standard-Webhooks HMAC-SHA256 over the raw body** (preferred, `RESEND_WEBHOOK_SECRET`/`WEBHOOK_SECRET` `whsec_…`); legacy `secretsEqual` body-secret/Bearer/Basic fallback retained; outbound HMAC-SHA256 |
| Signature verification against the raw request body | ✅ | `req.text()` before verify (`stripe/webhook/route.ts:28`) |
| Timestamp/replay protection | ✅ | Stripe ±300 s tolerance; event-id dedup w/ rollback (WH-01); payload-embedded timestamp outbound (WH-05 header deferred); per-IP limits |
| Secret management | ✅ | Fail-closed when unset (all four surfaces); never logged; org-scoped read; **rotation endpoint added (WH-04)** |
| Event authenticity | ✅ | Tenant resolved from the *signed* event only (WH-02 fixed); query params ignored |
| Event-type validation | ✅ | Stripe switch allow-list + `handled:false` default; `WEBHOOK_EVENTS` validated on outbound subscription CRUD; email forward-only statuses |
| Idempotency | ✅ | `P2002`, payment-intent unique dedupe, refund marker, email no-regress, event-id dedup |
| Duplicate-event handling | ✅ | Durable Postgres claim/release `ProcessedWebhookEvent` (rollback-on-failure keeps WH-01 semantics); DB unique constraints as cross-instance backstop (WH-06) |
| Ordering assumptions | ✅ | Forward-only transitions; atomic payment writes; no cross-event arrival-order dependency (documented in Verified OK) |
| Authorisation of state changes | ✅ | `businessId`-scoped DAO reads; webhook routes `requireOrg` + `authorizeOrg(settings:read/update)` incl. rotate |
| Safe retry behaviour | ✅ | Throws → 500 for Stripe retry (WH-01 fixed); benign no-match → 200 `handled:false`; batch tolerance on email |
| Logging without exposing secrets | ✅ | Structured ids/actions only; rotate audit stores metadata w/o secret |
| *Never trust because of known URL/provider* | ✅ | Signature/secret check is the only gate on all four inbound surfaces; outbound URL is the sole caller input, payload is server-built (SSRF §9) |

## Residual risks (accepted)

1. **WH-05 — no HTTP-level signed timestamp header on outbound deliveries** — replay defence lives inside the signed payload; receivers must parse-then-verify. Header envelope deferred (breaking-change coordination with consumers).
2. **WH-06 — single-instance in-memory rate limits/guards** (dedup now durable since 2026-09-28, F-4) — restart resets rate-limit counters and guard-ladder state; horizontal scaling multiplies limits. Correctness backstopped by DB idempotency + `ProcessedWebhookEvent` claims; Redis/KV seam stays open (A-09).
3. **Pending outbound deliveries are not resumed after restart** — `deliverWebhook(...).catch(() => {})` is fire-and-forget (`webhooks.ts:446`); rows stuck in `status: "pending"` after a crash have no boot-time retry sweep. Consumer-visible only as a missed delivery for that payload (events are user-visible in the deliveries UI for manual replay). *Documented; a sweep-on-boot job is the fix if it recurs.*
4. **Error-path route unit tests must stub `next/headers`** — `handleApiError` calls `await headers()` outside an active Next request scope in Vitest; suites that exercise ApiError paths mock it (`vi.mock("next/headers", …)` — see `tests/unit/email-webhook-signature.test.ts`), otherwise the real error is masked by the "called outside a request scope" throw. The 500-on-throw contract for Stripe retries is also verified at the handler level (WH-01 evidence).

---

## Addendum — hardening pass F-1…F-6 (2026-09-28)

Scope: the follow-up remediation plan for the webhook surfaces (approved with per-item decisions: F-2 dual-mode, F-4 Postgres dedup with rate limits left in-memory, F-1 dedicated Resend secret falling back to `WEBHOOK_SECRET`). All six items implemented and covered by new regression tests; gates `lint · typecheck · test · audit` green.

| ID | Item | Change | Evidence |
|---|---|---|---|
| F-1 | Resend route signature verification | `POST /api/email/webhook/resend` verifies the **Svix/Standard-Webhooks HMAC-SHA256** over the raw body (`svix` lib — 5-min timestamp replay window) before parsing. New env `RESEND_WEBHOOK_SECRET` (falls back to `WEBHOOK_SECRET`). Unconfigured → 401 fail-closed; bad/stale signature → 400; legacy Bearer/Basic retained when no `svix-id` header | `src/app/api/email/webhook/resend/route.ts`; `tests/unit/resend-svix.test.ts` |
| F-2 | Generic route dual-mode auth | `POST /api/email/webhook` prefers the same signature path (`svix-*` or `webhook-*` header aliases, `new Webhook(env.webhookSecret).verify(raw, …)`); the legacy body-`secret` gate still runs **before any DB read** when unsigned (`secret` now optional in the schema, required only on the unsigned path) | `src/app/api/email/webhook/route.ts`; `tests/unit/email-webhook-signature.test.ts` |
| F-3 | Processing timeouts | `withTimeout` (→ `ApiError(504)`) wraps claim+process on the Stripe route, both email webhook routes, and the cron sweep; `maxDuration = 15` exported on each. Timer always cleared (no open handles in tests) | `src/server/api-utils.ts:28`; route files; `tests/unit/webhook-dedupe.test.ts` |
| F-4 | Durable replay protection | New Postgres table `ProcessedWebhookEvent` (`${source}:${eventId}` PK, 30-day rows, opportunistic prune throttled 1 h) with `claimEvent`/`releaseEvent`. Stripe `seenEvents` Map removed — claims per `event.id`; Resend claims per `svix-id` (per delivery); generic email claims `messageId:STATUS`. **Release on real failure preserves WH-01 retry semantics** (timeout does *not* release — a 504 keeps the claim so a concurrent duplicate stays a duplicate) | `src/server/webhook-dedupe.ts`, migration `20260928120000_processed_webhook_events`; `tests/unit/webhook-dedupe.test.ts` |
| F-5 | Status codes / schema validation | Malformed JSON and schema-invalid payloads on both email webhook routes now return **400** instead of a silent 200 (Resend previously 200'd auth failures — F11 — and invalid payloads) | route files; `tests/unit/inbound-webhook-auth.test.ts`, `resend-svix.test.ts` |
| F-6 | Stripe envelope validation | After `constructEvent` succeeds, the envelope is validated with a zod schema (`id`/`type`/`data.object`/`account`/`created`) — unexpected envelopes → 401 rather than being dispatched | `src/server/stripe/webhooks.ts` |

Residual after this pass: **WH-06 rate-limit/guard counters** remain in-memory (accepted), **WH-05** outbound header signing unchanged, and inbound rate limits stay per-IP in-process by decision.
