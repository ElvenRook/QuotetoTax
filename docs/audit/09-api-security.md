# Section 9 — API Security Audit (QuotetoTax)

> Per `docs/Master Security Audit.md` §9 (lines 416–457), findings format §30, false-positive control §31, severity §29. Method: generated full endpoint inventory (`docs/audit/_endpoint-inventory.tsv`, **218** route files) then static review of every route's auth guard, body/query validation, rate limiting, ownership/tenant scoping and error handling; library-source traces of better-auth 1.7.2 organisation invitation validation; targeted greps for mass assignment, pagination caps, SSRF validators, path traversal, CORS, debug endpoints and raw `console.*` in routes. Execution safety gate §0 observed: **no production HTTP requests, no config or secret changes, no secret values printed, no application code modified** — static analysis only; attack-class probes against production marked *Not Executed — Production Safety Restriction*. Collected 2026-09-24 at `main` (`2ff213e`); suite baseline at collection **1465/108 green**. **Fix pass same day (user: "fix them all"):** AP-01…AP-06 implemented with regression tests; gates re-run **lint ✅ · typecheck ✅ · test 1503/111**.

Covers §9's checklist: authentication, authorisation, input validation, output encoding, schema validation, method restrictions, rate limiting, request size limits, pagination limits, resource ownership, tenant isolation, error handling, sensitive-data exposure, replay risk, idempotency, logging — plus all 15 mandated test classes (BOLA/IDOR, injection, mass assignment, parameter pollution, unexpected HTTP methods, path traversal, SSRF, unrestricted resource consumption, excessive data exposure, broken object-level permissions, broken function-level permissions, API key misuse, unauthenticated internal endpoints, debug/test endpoints, undocumented endpoints). Builds on §5 (**A-01…A-14**), §6 (**R-01…R-14**), §7 (**M-01…M-07**), §8 (**D-01…D-07**) and threat model **T1/T8** — those are cross-referenced, not re-proven, per house rules.

**API surface summary:** 218 route files · method histogram GET 136 / POST 110 / DELETE 36 / PATCH 25 / PUT 13 · **183** routes pair `requireOrg` + `authorizeOrg` · **5** use `requireOrg` only (self-scoped: `events`, `import/status/[jobId]`, `notifications`, `notifications/preferences`, `stripe/onboarding/return` — R-07 allowlist) · **5** `requireApiUser` (attachments/duplicate/requote/email-status/onboarding) · **7** portal · **5** `/api/v1` (API-key + per-route scope) · **6** intentionally public (`auth/[...all]`, `email/webhook`, `health`, `portal/auth/request-link`, `portal/auth/signout`, `v1/health`) · **1** cron (`CRON_SECRET`, fail-closed) · **1** Stripe webhook (signature). Initial "no auth signal" list of 11 fully resolved — no unauthenticated internal endpoint found.

## Findings register

| ID | Severity | Finding | Affected area | Status | Exploitability | Impact |
|---|---|---|---|---|---|---|
| AP-01 | Medium | Webhook **update** path skips the SSRF URL checks that **create** enforces — `PATCH /api/webhooks/{id}` accepts `http://` and private/metadata hosts | `src/server/webhooks.ts` create vs update; `src/app/api/webhooks/[id]/route.ts` | **Fixed** (shared `assertSafeWebhookUrl` + `isWebhookUrlSafe` refine + dispatch-time re-check; PATCH/DELETE rate-limited 5/min) | Requires `settings:update` session (authenticated insider or stolen cookie) | Server-side request to attacker-chosen HTTP(S) target on next event dispatch → internal recon / cloud-metadata probe from app egress |
| AP-02 | Low | Certificates list pagination uncapped — `take`/`skip` are bare `Number()` with no min/max; DAO defaults 50 but accepts any positive value | `src/app/api/certificates/route.ts`; `src/server/certificates.ts` | **Fixed** (`listCertificates` clamps `take` 1..100, `skip` ≥ 0) | Authenticated `certificate:read`; single request | Unrestricted resource consumption (large `take` → full-table dump inside own tenant); contrast: clients/invoices/quotes/notifications cap at 100 |
| AP-03 | Low | Mutating-endpoint rate-limit coverage incomplete — **66 of 147** POST/PUT/PATCH/DELETE routes call no `rateLimitHeaders` (session/auth still required); limiter itself is in-memory single-instance (A-09) | Inventory sweep of `src/app/api/**/route.ts`; `src/server/rate-limit.ts:10` | **Fixed** (baseline `mut:` limits on all previously-unthrottled mutators; special cases: portal pay 20/min, signout 30/min, stripe webhook 120/min; coverage sweep = 0 handlers without) | Authenticated (or cookie theft); resets on redeploy | Brute-force / write-amplification headroom on unthrottled mutating routes; amplifies A-09 |
| AP-04 | Low | **26** routes parse JSON bodies without Zod (`readJson`/`req.json` + ad-hoc `typeof`/manual field picks) — validation quality varies route-to-route | Listed in AP-04 detail (self-assessment ×11, floor-plan ×4, tax-quarters ×3, notifications ×2, team ×2, allocate/unallocate, category-mappings, follow-up, attachments) | **Fixed** (all 26 converted to `Schema.safeParse` → 422 fieldErrors; request-body sweep = 0 non-Zod) | Authenticated | Weaker schema guarantees; future field additions can silently enter Prisma `data` if a spread is widened; mass-assignment *today* largely blocked by explicit key whitelists (see test-class results) |
| AP-05 | Informational | API-key scope strings are free-form (`z.array(z.string())`, no allowlist); `requireScope` also honours literal `*` | `src/app/api/api-keys/route.ts`; `src/app/api/v1/auth.ts`; `src/server/api-keys.ts` | **Fixed** (`API_KEY_SCOPES` enum in route schema + DAO check; `*` removed from `requireScope`; dead `hasScope` deleted) | Requires `settings:create` (already privileged in-tenant) | Typos create silently-useless keys; `*` is an intentional super-scope but undocumented; no cross-tenant path (key → `businessId` row) |
| AP-06 | Informational | Webhook create-path SSRF filter is hostname-string only — no DNS resolution (rebinding residual); update path has **no** filter at all (AP-01); block-list misses some loopback forms | `src/server/webhooks.ts` | **Fixed** (shared validator: HTTPS-only, loopback/CGNAT/IPv6 private/decimal-encoding blocks, DNS `lookup` fail-closed re-check in `assertSafeWebhookUrlResolved` used at dispatch) | Authenticated webhook admin | Defence-in-depth gap on an already-authenticated feature |
| A-09 (§5) | *(carried)* | In-memory single-instance rate limiters; multi-value XFF IP resolution inconsistency | `rate-limit.ts:10`, better-auth `ip.mjs` | Re-confirmed by AP-03 sweep | Deployment-dependent | Limits reset on redeploy; shared buckets |
| R-07 (§6) | *(carried)* | `requireOrg` without `authorizeOrg` allowlist (5 routes, self-scoped) | events, import/status, notifications ×2, stripe return | Re-verified — all self-scoped or state-return | n/a | Documented residual, no object-level access |
| M-05 (§7) | *(carried)* | No RLS — tenant isolation is app-layer only (D-05 sequenced first) | All tenant queries | Unchanged | n/a | Cross-reference only |
| A-01…A-08, A-10…A-14 (§5) | *(carried)* | Auth-layer findings that shape API exposure (reset path, idle timeout, OAuth state, 2FA codes, email flood, …) | §5 report | Unchanged (user deferred fixes) | n/a | Cross-reference only |
| M-01…M-04 (§7) | *(fixed §7)* | Object-level FK validation gaps on recurring/calendar/supplier-bill/certificate writes | §7 report | Fixed & pushed `f596ff5` | n/a | Regression suites in place |
| D-01…D-07 (§8) | *(fixed §8)* | DB-layer findings | §8 report | Fixed & pushed `2ff213e` | n/a | Cross-reference only |

---

### [Medium] Webhook update path bypasses SSRF URL validation

Status: **Fixed** (2026-09-24)

Risk:
Creating a webhook subscription runs a deliberate SSRF filter (HTTPS-only; block `localhost`, `127.0.0.1`, `::1`, `10.*`, `172.*`, `192.168.*`, `169.254.169.254`, `*.internal`, `*.local`). Updating the same subscription's `url` does not: the route schema is only `z.string().url().optional()` (allows `http://` and any host), and `updateWebhookSubscription` writes `updates.url.trim()` straight to the database with no scheme or host check. The next outbound event delivery will call the attacker-chosen URL from the application's egress IP.

Affected Area:
- `src/server/webhooks.ts:116-147` — `createWebhookSubscription` SSRF filter (HTTPS + private-host block-list)
- `src/server/webhooks.ts:191-210` — `updateWebhookSubscription`: no URL validation; `data.url = updates.url.trim()` at line 200
- `src/app/api/webhooks/[id]/route.ts:9-13` — `UpdateWebhookSchema.url = z.string().url().optional()` (no `https`, no host rules)
- `src/app/api/webhooks/[id]/route.ts:34-58` — `PATCH` handler; **no `rateLimitHeaders`** (create route has 5/min, `webhooks/route.ts:49`)

Evidence:
- Side-by-side: create rejects `http://127.0.0.1/x` (`webhooks.ts:131-146`); update accepts it (no equivalent block).
- `UpdateWebhookSchema` quoted above; `updateWebhookSubscription` body quoted above — control flow from `PATCH` → `safeParse` → `updateWebhookSubscription` contains zero host checks.
- Delivery path (`dispatchWebhookEvent` / delivery runner in same file) fetches `row.url` unconditionally when an event fires — no second validation at send time (static read of file; no live dispatch executed).

Attack Scenario:
Authenticated attacker with `settings:update` (any admin, or a stolen session cookie — see A-02 idle-timeout gap) PATCHes an existing enabled webhook to `http://169.254.169.254/latest/meta-data/` or an internal hostname, waits for the next business event (or triggers one), and reads the response status/`lastError`/delivery history. Alternatively points the URL at an attacker server to exfiltrate the HMAC-signed payload body (signing secret is also returned by `GET /api/webhooks/{id}` to any `settings:read` holder — by design, `route.ts:26-27`).

Impact:
Server-side request forgery from the app's network position; cloud instance-metadata / internal-service probing that the create-path filter was explicitly written to prevent; signed-payload disclosure to a chosen host (payload contains business event metadata). Not unauthenticated, not cross-tenant — Medium per §29.

Reproduction / Test:
Static (quoted code paths above). Live SSRF probe against production webhook delivery: **Not Executed — Production Safety Restriction.** Safe regression: unit test that `updateWebhookSubscription({ url: "http://10.0.0.1/" })` throws the same `ApiError` as create.

Root Cause:
SSRF validation was implemented inside the create DAO only, not shared with update; route schema did not encode the same policy (`https` + host allow/deny), so the two paths diverged.

Recommended Fix: ✅ Implemented
1. Extracted create-path URL check into `assertSafeWebhookUrl(url)`; called from `createWebhookSubscription`, `updateWebhookSubscription`, and route schemas via `isWebhookUrlSafe` refine (defence in depth).
2. `rateLimitHeaders` 5/min added to `PATCH`/`DELETE /api/webhooks/{id}` (matches create).
3. Dispatch-time re-check: `assertSafeWebhookUrlResolved` (DNS lookup, fail-closed) before `fetch`.

Regression Test:
✅ `tests/unit/webhook-ssrf.test.ts` — update with `http://`, `127.0.0.1`, `169.254.169.254`, `*.internal` → rejected; valid `https://example.com/hook` → accepted; create and update share the same validator; DNS-resolved private IP rejected (rebinding/fail-closed).

Verification:
`grep -n assertSafeWebhookUrl src/server/webhooks.ts` shows create, update, and dispatch call sites; unit tests green.

---

### [Low] Certificates list pagination is uncapped

Status: **Fixed** (2026-09-24)

Risk:
`GET /api/certificates?take=…&skip=…` converts query params with bare `Number()` and forwards them to Prisma. The DAO uses `opts.take ?? 50` with **no** `Math.min` upper bound (unlike `listClients`, `listInvoices`, `listQuotations`, `listNotifications`, `listRecurringInvoices`, which all cap at 100). An authenticated reader can request the entire certificate set in one response, and a non-numeric / negative `take` reaches Prisma as `NaN`/negative (Prisma rejects negative `take` with a runtime error → 500 via `handleApiError`).

Affected Area:
- `src/app/api/certificates/route.ts:21-33` — `take`/`skip`/`expiringWithinDays` all bare `Number()`
- `src/server/certificates.ts:507` — `const take = opts.take ?? 50;` (no cap)
- Contrast caps: `clients.ts:42`, `invoices.ts:411`, `quotations-dashboard.ts:40`, `notifications.ts:126`, `recurring-invoices.ts:403`

Evidence:
- Code as quoted. Inventory classifies the route `org,zod` for POST body only — GET query path has no schema.

Attack Scenario:
Authenticated `certificate:read` member (or stolen session) loops `take=100000` to force large serialisations — CPU/memory pressure on the Node process; useful as a force-multiplier alongside AP-03 (no rate limit on this GET either).

Impact:
Unrestricted resource consumption within the caller's own tenant (no cross-tenant data risk — `businessId` scoping intact). Availability risk under concurrency; 500s on malformed `take`.

Reproduction / Test:
Static. Live large-`take` probe: **Not Executed — Production Safety Restriction.**

Root Cause:
Pagination bounds enforced ad-hoc per DAO; certificates DAO predates (or missed) the shared cap pattern.

Recommended Fix: ✅ Implemented
In `listCertificates`: `const take = Math.min(Math.max(opts.take ?? 50, 1), 100);` and `const skip = Math.max(opts.skip ?? 0, 0);`.

Regression Test:
✅ `tests/unit/certificate-pagination.test.ts` — `take: 9999` → Prisma `findMany` called with `take: 100`; `skip: -5` → `0`; defaults preserved; tenant `businessId` scoping intact.

Verification:
Unit tests green; sweep confirms clamped bounds.

---

### [Low] Incomplete rate limiting on mutating endpoints

Status: **Fixed** (2026-09-24)

Risk:
Sweep of all 147 routes whose methods include POST/PUT/PATCH/DELETE: **81** call `rateLimitHeaders`, **66** do not. Unthrottled examples include `DELETE /api/api-keys/{id}`, `POST /api/assets/{id}/dispose`, bank-transaction match/unmatch/bulk-match, `POST/DELETE /api/business/logo`, certificate CRUD+upload+sign, client CRUD, credit-note CRUD, `POST /api/import/providers/{provider}/import`, `POST /api/invoices/{id}/pay`, and the webhook PATCH/DELETE pair (see AP-01). All still require session (or API key / signature) auth — this is defence-in-depth, not an auth bypass. The limiter itself is in-memory (`Map`, wiped on redeploy) — carried **A-09**.

Affected Area:
- 66 route files listed by the sweep (regenerate: inventory TSV ∩ `rateLimitHeaders` grep)
- `src/server/rate-limit.ts:10` — module-level `buckets` Map, single instance

Evidence:
- Automated count this section: `mutating_endpoints=147 without_rateLimit=66`.
- Public/sensitive paths that **are** limited: auth wrapper, AI, portal magic-link/verify, share accept, email webhook (20/min/IP), cron, api-key create, test-email/test-sms, distance, logo upload content-length check.

Attack Scenario:
Stolen session or malicious insider fans out write/delete calls faster than business logic would allow — e.g. tight loop on `POST /api/invoices/{id}/pay` or `DELETE /api/api-keys/{id}` — to exhaust DB connections, trigger error-reporting spam, or race state machines. Cross-tenant impact still blocked by `requireOrg`+`authorizeOrg` (§6) and `findFirst({id,businessId})` (§7).

Impact:
Availability / abuse amplification; noisy-neighbour risk on shared Railway instance; resets every deploy (A-09). No confidentiality breach demonstrated.

Reproduction / Test:
Static count (reproducible). High-volume probe: **Not Executed — Production Safety Restriction.**

Root Cause:
Rate limiting applied per-route by authors rather than by a blanket policy on mutating methods; no lint/test asserts coverage.

Recommended Fix: ✅ Implemented
1. Baseline `rateLimitHeaders(\`mut:<method>:<memberId>\`, { limit: 60, windowMs: 60_000 })` inserted after auth on every previously-unthrottled mutating handler (codemod + manual pass). Special cases: `POST /api/invoices/{id}/pay` 20/min by IP/clientId; `POST /api/portal/auth/signout` 30/min by IP; `POST /api/stripe/webhook` 120/min by IP (signature is the real gate); quotation duplicate/requote 60/min by user.
2. Structural wrap-in-`withOrg` policy deferred (noted for §10 / follow-up); A-09 KV seam unchanged.
3. A-09 multi-instance limiter still open (carried).

Regression Test:
Coverage sweep post-fix: **`mutating_handlers_without_rl = 0`** (per-handler check over every `export async function POST|PUT|PATCH|DELETE` body in `src/app/api/**/route.ts`).

Verification:
Sweep = 0; lint/typecheck/test green (1503/111).

---

### [Low] Twenty-six routes accept JSON without schema validation

Status: **Fixed** (2026-09-24)

Risk:
Dominant pattern is Zod (`safeParse` → 422). **26** route files read a JSON body and validate by hand (`typeof`, field loops, allowlisted key construction). Quality is uneven: `category-mappings` checks two string fields; `self-assessment/adjustments` builds a `data` object only from an explicit `[bodyKey, dbKey]` map (safe); several floor-plan / tax-quarter / notification routes coerce loosely. No `.passthrough()` schemas found; the three `...spread` sites (`clients` create, `jobs/[id]/costs`, `self-assessment` adjustments create) spread **validated or explicitly-built** objects — mass assignment not demonstrated (§31).

Affected Area (complete list from sweep):
`category-mappings`, `credit-notes/[id]/allocate`, `invoices/[id]/payments/unallocate`, `notifications`, `notifications/preferences`, `quotations/[id]/attachments`, `quotations/[id]/floor-plan/{calibrate,detect,generate,rooms}`, `quotations/[id]/follow-up`, `self-assessment/[taxYear]/{adjustments,capital-allowances,capital-gains,dividends,employments,gift-aid,pensions,properties,savings,tax-identity}`, `tax-quarters`, `tax-quarters/[id]/expenses`, `tax-quarters/[id]/expenses/[expenseId]`, `team/active`, `team/invite`.

Evidence:
- Automated scan: files matching `readJson|req.json` but not `safeParse|z.object|Schema.parse` → 26 paths (quoted above).
- Mass-assignment greps: no `.passthrough`/`.strict` misuse; `findFirst({id` without `businessId` → 0 hits outside known-safe helpers; spreads resolve to validated objects (traced).

Attack Scenario:
Today: limited — auth + explicit field picks block classic mass assignment (`businessId`, `role` injection into Prisma `data` not found on these paths). Tomorrow: a maintainer adds `...body` or widens a manual pick without noticing there is no schema. `team/invite` casts `body.role` to `"owner"|"admin"|"member"` with no app-side allowlist — **library control verified**: better-auth `crud-invites.mjs:104-123` validates role against `defaultRoles`/custom roles enum and rejects non-owner callers inviting as `creatorRole` (owner). So role injection is fail-closed at the library, not at the app (Informational residual, folded into AP-04).

Impact:
Inconsistent validation guarantees; latent mass-assignment risk; harder for reviewers to see the contract per endpoint.

Reproduction / Test:
Static inventory (list above). Exploit PoC not pursued — no concrete unsafe spread found (§31: do not report pattern alone as confirmed vulnerability).

Root Cause:
Validation strategy not enforced uniformly; no lint rule or review checklist requiring Zod (or equivalent) on every mutating body.

Recommended Fix: ✅ Implemented
All 26 routes migrated to Zod `Schema.safeParse(body)` → `jsonError("Invalid input", 422, fieldErrors)` (or existing `handleApiError` envelope where already established). `team/invite` role now `z.enum(["owner","admin","member"]).default("member")` at the app layer (library control retained as defence in depth). Residual `JSON.parse` in `import/status/[jobId]` is DB-stored job errors, not a request body; `auth/[...all]` is the better-auth catch-all.

Regression Test:
✅ Sweep: route files containing `readJson(`/`req.json()` must also contain `safeParse` → **`no_zod_request_body = 0`** (post-fix).

Verification:
Sweep = 0; typecheck/tests green (1503/111).

---

### [Informational] API-key scopes are free-form and `*` is a silent super-scope

Status: **Fixed** (2026-09-24)

Risk:
`POST /api/api-keys` accepts `scopes: z.array(z.string()).min(1).max(20)` — any strings. `requireScope` passes if the key holds the exact scope **or** literal `"*"`. There is no server-side allowlist of `read:quotes` / `read:invoices` / `read:clients`, so typos create keys that 401 forever, and `*` grants every current and future v1 scope without documentation. Key material itself is sound: `qm_live_` + 32 random bytes, SHA-256 at rest, shown once, tenant-bound via `businessId` on the row, `authenticateApiKey` fail-closed.

Affected Area:
- `src/app/api/api-keys/route.ts:10-14,37-45`
- `src/app/api/v1/auth.ts:34-38` — `scopes.some(s => s === required || s === "*")`
- `src/server/api-keys.ts:69-95,98+` — create/validate
- Dead helper `hasScope` in `api-keys.ts` (never called by routes — v1 uses `requireScope`)

Evidence:
Quoted code; v1 routes (`quotations`, `invoices`, `clients`, `clients/[id]`) each call `authenticateApiKey` + `requireScope(scopes, "read:…")`. `hasScope` grep: zero call sites in `src/app`.

Attack Scenario:
No privilege escalation beyond the creating admin's own tenant: scopes only gate v1 reads already scoped to `key.businessId`. Risk is operational (accidental `*`, dead scopes, dead helper confusion).

Impact:
None demonstrated beyond hygiene; documented so §9 does not "assume key misuse without testing" — tested, not misusable cross-tenant.

Reproduction / Test:
Static. Live key creation: **Not Executed** (would write prod-like data; not needed for the negative result).

Recommended Fix: ✅ Implemented
Allowlist `API_KEY_SCOPES = ["read:quotes","read:invoices","read:clients"]` in `CreateApiKeySchema` (`z.array(z.enum(...))`); same allowlist enforced in `createApiKey` DAO (`Invalid API key scope`); `*` removed from `requireScope` (comment documents AP-05); dead `hasScope` deleted.

Regression Test:
✅ `tests/unit/api-key-scopes.test.ts` — create with `["not-a-scope"]` / `["*"]` / mixed → rejected; `["read:quotes"]` → accepted; `requireScope(["*"], "read:quotes")` throws; prefix non-match; empty list fails.

Verification:
Schema rejects unknown scopes; tests green.

---

### [Informational] Webhook SSRF filter is hostname-string only (rebinding residual)

Status: **Fixed** (2026-09-24); exploitation not demonstrated

Risk:
Even the create-path filter (post-AP-01-fix baseline) compares `parsed.hostname` strings only — it does not resolve DNS and re-check the address, so a domain that later resolves to a private IP (DNS rebinding / short-TTL) bypasses it. Block-list also omits some loopback forms (`127.1`, `0.0.0.0`, decimal/octal encodings — note `/api/distance` has a separate `PRIVATE_IP_PATTERNS` check that **does** cover encodings; webhooks do not reuse it).

Affected Area:
- `src/server/webhooks.ts:124-147`
- Contrast: `src/app/api/distance/route.ts` (route-level private-IP patterns incl. encodings)

Evidence:
Code quoted; no resolver in the delivery path (static).

Attack Scenario:
Attacker who controls DNS for an allow-looking domain points it at `169.254.169.254` only when the app resolves it. Requires authenticated webhook admin + DNS control; delivery must fire.

Impact:
Same class as AP-01 but harder; defence-in-depth only once AP-01 is fixed.

Reproduction / Test:
Static. Live rebinding: **Not Executed — Production Safety Restriction.**

Recommended Fix: ✅ Implemented
Shared `assertSafeWebhookUrl` covers HTTPS-only, loopback/hostnames (`.localhost`/`.internal`/`.local`/`.localdomain`), decimal/partial-dotted IPv4 encodings, full IPv4 private + CGNAT 100.64/10, IPv6 private/ULA/link-local/IPv4-mapped; `assertSafeWebhookUrlResolved` does `dns.lookup` all-addresses re-check (fail-closed) and runs before every `dispatchWebhookEvent` fetch.

Regression Test:
✅ `tests/unit/webhook-ssrf.test.ts` — hostname and mocked-`dns.lookup`-resolving-to-private-IP cases rejected for create/update/dispatch.

Verification:
Validator tests cover hostname and resolved-IP cases; full suite green.

---

## Checklist coverage (§9 lines 420–437)

| Dimension | Result | Notes |
|---|---|---|
| Authentication | **Covered** | 183 org+authz · 5 self-scoped org · 5 `requireApiUser` · 7 portal · 5 API-key · 6 public (justified) · 1 cron secret · 1 Stripe signature — full table in inventory TSV |
| Authorisation | **Covered (§6)** | `authorizeOrg` permission strings on 183; R-07 allowlist of 5 re-verified; R-01…R-14 cross-ref |
| Input validation | **Fixed (AP-04)** | All request-body routes on Zod `safeParse`; residual = DB-only `JSON.parse` + better-auth catch-all; query `Number()` clamp fixed in certificates (AP-02) |
| Output encoding | **Pass** | All handlers return `NextResponse.json` / `jsonOk` envelopes; no HTML rendering in API routes; no CORS wildcards (grep: zero `Access-Control-Allow-Origin`) |
| Schema validation | **Fixed (AP-04)** | Dominant Zod pattern; 26 former exceptions converted |
| Method restrictions | **Pass** | Next.js App Router exports-only methods → automatic 405/405-equivalent for undefined verbs; no `*` route handlers; OPTIONS not manually opened |
| Rate limiting | **Fixed (AP-03) + A-09 carried** | All mutating handlers now call `rateLimitHeaders` (sweep = 0); in-memory single-instance still carried as A-09 |
| Request size limits | **Pass** | `readJson` enforces 2 MB `MAX_BODY_BYTES` (content-length + streaming); logo upload pre-checks length + magic bytes; attachment routes 2 MB |
| Pagination limits | **Fixed (AP-02)** | Core DAOs cap 100; certificates now clamp 1..100; a few `findMany` without `take` remain high but bounded (expenses 200, supplier-bills/time-tracking fixed 500) |
| Resource ownership | **Pass (§7)** | House pattern `findFirst({id, businessId}) → 404`; greps found no unscoped `findFirst({id` bypass; M-01…M-04 fixed |
| Tenant isolation | **Pass at app layer (§7/M-05)** | Every org route threads `org.businessId`; portal queries `clientId`+`businessId`; no RLS (M-05 carried) |
| Error handling | **Pass** | `handleApiError` → generic message + request id; no stack traces to clients; 404 on missing cross-tenant rows (no existence oracle beyond §6 notes) |
| Sensitive-data exposure | **Mostly pass** | API keys hashed, full key once; webhook signing secret returned to `settings:read` by design; integrations GET strips secrets; v1 payloads are DTOs; `GET /api/audit` gated `requireApiUser`/share-aware — spot-checked |
| Replay risk | **Accepted / documented** | Share/portal tokens: single-use + rate-limited (§5/§16); email webhook: status-only, idempotent updates; Stripe: signature with tolerance; state-changing POSTs rely on session cookies (no nonces — CSRF surface belongs to §11) |
| Idempotency | **Partial** | Document numbers unique (D-04 atomic now); payment/allocate endpoints not idempotency-key'd — business logic risk more than security; noted, not a vuln |
| Logging | **Pass with nit** | Structured `log()` + `writeAudit` on sensitive actions; only 2 `console.*` in routes (`events` SSE connect log with businessId/userId — authenticated; stripe webhook warn). No secret values logged in route code reviewed |

## Test-class results (§9 lines 441–455)

| Test class | Result | Evidence / cross-ref |
|---|---|---|
| BOLA/IDOR | **No new finding** | `findFirst({id,businessId})` convention + §7 isolation suite (`tests/integration/isolation.test.ts`); import/status job checked `job.businessId === org.businessId` |
| Injection | **No API-layer finding** | All SQL via Prisma; raw sites only A-03 (fail-closed, §5/§8); no `eval`/`Function`/shell in routes; detailed payloads → §10 |
| Mass assignment | **Not demonstrated; hardened (AP-04)** | No `.passthrough`; spreads traced to validated objects; `team/invite` role now `z.enum` app-side + better-auth enum + owner rule |
| Parameter pollution | **No finding** | `URL.searchParams.get` (last/first-wins single value); JSON bodies single-object; no `qs`-style array coercion |
| Unexpected HTTP methods | **Pass** | Export-driven handlers; no method-override reliance |
| Path traversal | **Pass** | `assertSafePath` + `safeFilename` + random 24-hex names in `storage.ts`; upload type sniffing |
| SSRF | **Fixed (AP-01, AP-06)** | Shared validator on create/update/schema/dispatch; DNS re-check fail-closed; encoding-aware IP blocks; distance route pattern now also applied to webhooks |
| Unrestricted resource consumption | **Fixed (AP-02, AP-03)** | Certificates `take` clamped 1..100; all mutating handlers rate-limited (sweep = 0); AI/portal/share already limited; A-09 carried |
| Excessive data exposure | **No new finding** | List DTOs serialise selected fields; webhook GET returns secret intentionally; v1 uses envelope DTOs |
| Broken object-level permissions | **No new finding (§7)** | M-01…M-04 fixed; suites green |
| Broken function-level permissions | **No new finding (§6)** | `authorizeOrg` on 183; R-07 five self-scoped routes re-checked; test-email/test-sms require `email:test`/`sms:test` + 5/min |
| API key misuse | **Fixed (AP-05)** | Hashing, prefix, expiry, revoke path OK; scopes allowlisted; `*` removed; `hasScope` dead helper deleted |
| Unauthenticated internal endpoints | **None found** | Initial 11 candidates all resolved (guards/signatures/secrets listed above); `/api/health` + `/api/v1/health` intentionally public (liveness/DB ping only) |
| Debug/test endpoints | **None found** | Only `settings/test-email` + `settings/test-sms` (properly gated, rate-limited, audited); no openapi/swagger/debug route files; no `NODE_ENV`/`DEBUG` branches inside `src/app/api` |
| Undocumented endpoints | **None found beyond inventory** | 218 route files all in TSV; no hidden `app/**/api` trees; no CORS origin reflection |

## Verified-clean inventory (highlights)

Full machine-readable list: **`docs/audit/_endpoint-inventory.tsv`** (path, methods, auth signals, file).

Public-by-design (6): `/api/auth/[...all]` (better-auth + wrapper limits), `/api/email/webhook` (secret + `secretsEqual` + 20/min/IP + Zod), `/api/health`, `/api/v1/health`, `/api/portal/auth/request-link` (5/15min/IP + Turnstile + no enumeration), `/api/portal/auth/signout`.

Cron: `/api/cron/sweep` — `CRON_SECRET`, fail-closed 503 if unset, `secretsEqual`.

Webhooks inbound: `/api/stripe/webhook` — `stripe-signature` verified via `verifyStripeWebhook`; fails closed if secret unset.

Capability tokens: `/api/share/[token]/*` — 192-bit random, rate-limited per token, Zod bodies; portal session separate from `qtt` (§5).

`requireOrg` without `authorizeOrg` (5, R-07): `events` (SSE, session only), `import/status/[jobId]` (tenant equality check), `notifications` + `notifications/preferences` (self-scoped to `session.user.id`), `stripe/onboarding/return` (OAuth return, self-scoped).

## Safety-gate log

- No production HTTP requests of any kind this section (inventory + static reads + greps only).
- No secret values printed; no env reads beyond code inspection.
- **Fix pass (same day):** application code modified per user approval ("fix them all"); local gates only (lint → typecheck → test). No deploy, no config/secret changes, no production traffic.
- Attack probes (SSRF live dispatch, pagination flood, high-volume mutating loop): **Not Executed — Production Safety Restriction** — static traces + unit regression tests suffice for AP-01/AP-02/AP-03 per §31.
- better-auth invitation validation read from `node_modules` (installed package source), not guessed.

## Open questions

1. Should webhook **PATCH** be restricted to `settings:manage` instead of `settings:update` (same class as R-12 server-side gates)?
2. ~~Is `*` an intentional API-key super-scope?~~ **Resolved in fix pass:** removed; only explicit allowlisted scopes.
3. Railway single-instance today — when multi-instance (or preview branches with sticky routing), A-09/AP-03 need the KV limiter seam: is Redis/Kv in plan?
4. `GET /api/webhooks/{id}` returns the signing secret to any `settings:read` holder — acceptable, or show-once + rotate?
5. Idempotency keys on `payments`/`allocate` — product decision, not a vuln (noted under checklist).
6. Structural `withOrg` baseline rate-limit wrapper (so new mutating routes cannot regress AP-03) — schedule with §10?

## Operator / next-section actions

1. **Fix pass complete (AP-01…AP-06):** all six implemented with regression tests; gates green (**lint ✅ · typecheck ✅ · test 1503/111**). Awaiting commit/push approval (stage by explicit path: source fixes + 3 unit tests + codemod script + this report + inventory TSV + session-state).
2. Carry into **§10 Input Validation**: former 26 non-Zod routes now schema'd — payload-test against the new schemas; `intParam` has no max (`src/lib/query.ts`) — clamp globally.
3. Session-state: mark §9 report + fix pass done; commit only on explicit approval.
4. Prior operator follow-ups unchanged (Railway `DATABASE_URL_DIRECT`, §8 OQ 1–3, Neon snapshot slot).
5. Carried open items: A-09 in-memory limiter (KV seam), R-07 allowlist, M-05 RLS (post-D-05).
