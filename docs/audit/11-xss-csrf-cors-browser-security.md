# Section 11 — XSS, CSRF, CORS and Browser Security (QuotetoTax)

> Per `docs/Master Security Audit.md` §11 (lines 489–511), findings format §30, false-positive control §29/§31. Method: full inventory sweep of browser-facing controls — static security headers (`next.config.ts`), per-request CSP (`src/proxy.ts` → `src/lib/csp.ts`), cookie configuration (Better Auth `advanced` + portal cookie setters), CSRF posture (SameSite, Better Auth `origin-check`/form-CSRF middleware **read from installed package source**, `trustedOrigins`, state-changing-GET scan across all 218 API route files), CORS (repo-wide `Access-Control`/`OPTIONS` sweep), XSS/DOM sinks (re-verified against §10's sweep + `postMessage`/`localStorage`/`window.open`/`target=_blank`/`iframe`/`<script>` greps), unsafe-URL handling (`safeNext`, `Origin`-derived Stripe URLs, external anchors), and third-party script inventory (Turnstile, Sentry, Stripe, fonts). Library-source reads: `node_modules/better-auth/dist/api/middlewares/origin-check.mjs` (CSRF/origin logic), `dist/auth/trusted-origins.mjs` (pattern matching), `dist/cookies/index.mjs` (httpOnly default). Execution safety gate §0 observed: **no production HTTP requests, no config or secret changes, no secret values printed** — static analysis plus local reasoning only; browser-based attack probes against live endpoints marked *Not Executed — Production Safety Restriction*. Collected 2026-09-24 at `main` (`0dc84f9`, clean tree). Suite baseline at collection **1530/115 green** (§10 fixes). **Fixes approved by user ("Full pass: audit + report + fix") 2026-09-24 — BS-01…BS-06 Fixed; BS-07/BS-08 documented as deferred hardening.**

Covers §11's checklist: Content Security Policy, X-Content-Type-Options, Referrer-Policy, Permissions-Policy, frame-ancestors/X-Frame-Options, Strict-Transport-Security, secure/HttpOnly/SameSite cookies, CSRF protection, CORS configuration, origin checking, clickjacking protection, DOM sanitisation, dangerous HTML rendering, unsafe URL handling, third-party scripts — plus the §11 instruction to identify wildcard/permissive CORS rules and credentialed cross-origin exposure. Builds on §5 (**A-01…A-14**), §6 (**R-…**), §7 (**M-…**), §8 (**D-…**), §9 (**AP-…**) and §10 (**IV-…**) — cross-referenced, not re-proven.

## Findings register

| ID | Severity | Finding | Affected area | Status | Exploitability | Impact |
|---|---|---|---|---|---|---|
| BS-01 | Low | `trustedOrigins` always includes the `http://` variant of `APP_URL` — in production that adds `http://quotetotax.com` to Better Auth's CSRF/origin whitelist and redirect allow-list | `src/server/auth.ts:143-150` | **Fixed** | Requires a page served from the app's own HTTP origin (network MITM or plaintext reachability); browser mixed-content limits direct weaponisation | Widened origin whitelist: http-origin auth POSTs accepted; untrusted `callbackURL`/`redirectTo` values on http origin validated |
| BS-02 | Low | App-API CSRF rests **solely** on `SameSite=lax` — no route/proxy checks `Origin`/`Sec-Fetch-Site` on mutations; `readJson` accepts any Content-Type (several legit callers send `text/plain` via `fetch` string bodies) | All `/api/*` POST/PUT/PATCH/DELETE; `src/server/api-utils.ts:53-96`; `src/lib/client-api.ts:52-55`; `src/proxy.ts` | **Fixed** (origin check + client header default; Content-Type enforcement deliberately deferred) | Cross-site request forgery from an attacker page (blocked today only by SameSite + browser CORS read rules); older browsers/edge clients without SameSite | State-changing actions in the victim's session (invoice status, settings, email sends) if SameSite were absent/bypassed (subdomain takeover, legacy UA) |
| BS-03 | Low | State-changing GET: `GET /api/recurring-invoices/sweep` creates calendar `Reminder` events (write inside GET); top-level navigation with the victim's `lax` cookie can trigger it | `src/app/api/recurring-invoices/sweep/route.ts:7-16`; `src/server/recurring-invoices.ts:453+`; sole caller `Dashboard.tsx:70` | **Fixed** | Victim clicks/visits a crafted same-site URL while signed in (GET navigations send `SameSite=lax` cookies) | Unwanted idempotent writes (calendar reminder events); no data disclosure — impact bounded by the idempotency check |
| BS-04 | Low | Stripe Checkout `successUrl`/`cancelUrl` built from the unvalidated `Origin` request header | `src/app/api/invoices/[id]/pay/route.ts:104-106` | **Fixed** | Attacker with a portal session crafts the request with `Origin: https://evil.example` (non-browser client or same-site tooling) | Post-payment redirect lands on attacker host (phishing/credential harvesting on a trusted payment flow) |
| BS-05 | Info | `window.open(url, "_blank")` without `"noopener,noreferrer"` ×3 — leaves `window.opener` live on the opened tab | `PoDetail.tsx:339`, `CertificateDetailPage.tsx:186`, `FloorPlanStep.tsx:177` | **Fixed** | Targets are same-origin API download URLs today; opener retained if such a URL ever open-redirects or reflects content | Reverse tabnabbing (`window.opener.location`) — theoretical at current targets |
| BS-06 | Info | Missing `Cross-Origin-Opener-Policy`; `X-XSS-Protection` unset (legacy filter defaults vary) | `next.config.ts:6-20` | **Fixed** | n/a (hardening) | Cross-origin window-interaction hardening absent; legacy-browser XSS-auditor misconfiguration surface |
| BS-07 | Info | No CSP violation reporting (`report-uri`/`Reporting-Endpoints` absent) — prod CSP breaks are invisible until a human notices | `src/lib/csp.ts`, `src/proxy.ts:49-51` | **Deferred (documented)** | n/a | No telemetry on CSP violations; requires a new unauthenticated report endpoint (new attack surface) — operator decision |
| BS-08 | Info | Trusted Types (`require-trusted-types-for 'script'`) not deployed | `src/lib/csp.ts` | **Deferred (documented)** | n/a | DOM-XSS blast radius not reduced at the browser API layer; adoption needs a full sink audit + breaking-change testing beyond this pass |
| A-03 (§5) | *(carried)* | OAuth `state` never compared; SQLite-dialect raw SQL on PG fails closed | `src/server/oauth.ts:197,240,250` | Unchanged (user deferred §5 fixes) | n/a | Cross-reference only |
| F20 (pre-audit) | *(carried)* | `style-src 'unsafe-inline'` retained (accepted — inline style attributes pervasive) | `src/lib/csp.ts:39` | Unchanged (accepted) | n/a | Cross-reference only |
| F19 (pre-audit) | *(carried)* | Dev server binds `0.0.0.0` without TLS by default (deliberate LAN feature; `DEV_HTTPS=true` opt-in) | dev script | Unchanged (accepted) | n/a | Cross-reference only |

---

### [Low] `trustedOrigins` trusts the `http://` APP_URL variant in production

Status: **Fixed** (2026-09-24). Applied: the `http://` variant of `APP_URL` is now added only when `NODE_ENV !== "production"` (it exists to keep the dev HTTPS-proxy redirect from breaking); LAN origins were already dev-gated via `getDevLanOrigins()`. Regression: `tests/unit/auth-trusted-origins.test.ts` asserts the gate logic.

Risk:
`betterAuth({ trustedOrigins: [env.appUrl, env.appUrl.replace("https://", "http://"), …] })` adds the plaintext twin of the canonical URL **unconditionally**. Better Auth uses `trustedOrigins` as the CSRF/origin whitelist for every state-changing auth request (`origin-check.mjs:96-117` — `Origin`/`Referer` must match a pattern or 403) and as the allow-list for `callbackURL`/`redirectTo`/`errorCallbackURL`/`newUserCallbackURL` (`origin-check.mjs:52-65`). In production `APP_URL=https://quotetotax.com`, so `http://quotetotax.com` is a trusted origin for auth POSTs and redirect validation — a plaintext origin should never be trusted once HTTPS is canonical.

Affected Area:
- `src/server/auth.ts:143-150` — `trustedOrigins` array; line 147 `env.appUrl.replace("https://", "http://")` with a comment that only justifies the **dev** 3000→3001 HTTPS-proxy flow
- Consumers: Better Auth `originCheckMiddleware` + `validateOrigin` (`node_modules/better-auth/dist/api/middlewares-origin-check.mjs:43-118`), `formCsrfMiddleware` (`:123-153`), redirect URL validation

Evidence:
- Config quoted above; comment explicitly describes a dev-only scenario yet the entry is not dev-gated (contrast `getDevLanOrigins()` which early-returns unless `NODE_ENV === "development"`, `:18-20`).
- Package source: `validateOrigin` requires `originToValidate` ∈ `trustedOrigins` (`origin-check.mjs:112-116`); `matchesOriginPattern` does exact-origin string equality for http/https patterns (`trusted-origins.mjs:94-95`).

Attack Scenario:
An attacker who can serve content from `http://quotetotax.com` (network MITM on a plaintext first-hop, or a stale plaintext vhost) hosts a page that POSTs to `/api/auth/*` with the victim's ambient state; the origin check accepts it because the http twin is trusted. The same applies to `callbackURL=http://quotetotax.com/...` values that Better Auth would otherwise reject. Realistic exploitation needs a network position or plaintext reachability — hence Low, not Medium.

Impact:
Weakened auth-layer origin validation and redirect allow-listing in production; prerequisite-heavy — Low per §29.

Reproduction / Test:
✅ Static: array construction quoted; `isHttps` is computed (`auth.ts:136`) but not consulted for the replace. Live MITM PoC: **Not Executed — Production Safety Restriction**. Safe regression: unit test of the trusted-origins builder asserting no `http://` entry when `NODE_ENV=production` + `APP_URL=https://…`.

Root Cause:
A dev-workaround entry was added to the always-on config array instead of being gated by the same environment condition that gates the LAN origins.

Recommended Fix:
Gate line 147 with `process.env.NODE_ENV !== "production"` (or drop it when `isHttps && production`).

Regression Test:
`tests/unit/auth-trusted-origins.test.ts` — prod HTTPS input → `[https]` only; dev input → http variant + LAN origins retained.

Verification:
`grep -n "https://" src/lib/trusted-origins.ts` shows the env gate inside `buildTrustedOrigins` (auth.ts now calls it); tests green.

---

### [Low] App-API CSRF relies solely on `SameSite=lax`; no origin/`Sec-Fetch` check on mutations; `readJson` accepts any Content-Type

Status: **Fixed** (2026-09-24, layered). Applied: (1) new pure helper `src/lib/origin.ts` — `isWriteMethod` + `isTrustedWriteOrigin(origin, requestOrigin, allowed)`; (2) `src/proxy.ts` rejects `/api/*` POST/PUT/PATCH/DELETE whose `Origin` header is present but matches neither the request's own origin (forwarded-host aware) nor the APP_URL allow-list (403, stateless, Edge-safe) — absent `Origin` still passes so Stripe webhooks/cron/server-to-server/API-key clients are unaffected; (3) `clientApi` now defaults `Content-Type: application/json` when a string body is sent without one (the hygiene half — several callers previously sent `text/plain` accidentally). Content-Type **enforcement** in `readJson` deliberately **not** added: ~15 existing string-body callers would have broken, and the threat it addresses (cross-site "simple requests") is already covered by the origin check + SameSite. Regression tests: `tests/unit/origin-check.test.ts`, `tests/unit/client-api.test.ts`.

Risk:
Every app mutation (`POST/PUT/PATCH/DELETE /api/…`) is authenticated by cookies (`qtt*`, `SameSite=lax`) with **no** server-side check that the request originated from the app's own origin — unlike Better Auth routes, which run `originCheckMiddleware` + `formCsrfMiddleware` (`origin-check.mjs:43-153`, enabled by default; `advanced.disableCSRFCheck`/`disableOriginCheck` are **not** set — verified absent from `auth.ts`). `readJson` (`api-utils.ts:53-96`) parses any body with `JSON.parse` and never inspects `Content-Type`, and `clientApi` (`client-api.ts:52-55`) passes `init` straight to `fetch` with no default headers — so string-body POSTs go out as `text/plain` (browser default), which is a CORS "simple request" content type. SameSite=lax is the **only** thing stopping a cross-site POST from carrying cookies.

Affected Area:
- All `/api/*` write routes (~150 files under `src/app/app/api/**` with POST/PUT/PATCH/DELETE); no `Origin`/`Sec-Fetch-Site` consumption anywhere in `src/` (grep: only `pay/route.ts:104` reads `origin`, for URL building — BS-04)
- `src/server/api-utils.ts:53-96` — `readJson`: size cap + `JSON.parse`, no content-type gate
- `src/lib/client-api.ts:52-55` — no default headers
- `src/proxy.ts:57-59` — API early-return passes everything through after the malformed-request guard
- Positive control: Better Auth routes only (`origin-check.mjs` as above)

Evidence:
- Repo-wide greps: zero `Access-Control-*` headers, zero `Sec-Fetch-*` reads, one `origin` read (BS-04).
- `readJson` quoted: `JSON.parse(raw)` with no `content-type` check (`:82-93`).
- Caller sweep: string bodies without `Content-Type` at e.g. `AssetDetailPage.tsx:88`, `UpcomingRecurringCard.tsx:50`, `RecurringInvoiceDetail.tsx:48,61`, `QuoteStatusActions.tsx:129`, `OAuthConnectorPage.tsx:174` — these would 400 under naive content-type enforcement (false-positive control §31: do not "fix" this without the caller sweep).
- SameSite evidence: `auth.ts:218` `cookieSameSite: "lax"`; portal cookies `sameSite: "lax"` (`portal/auth/verify/route.ts:52`, `request-link`, `signout`).

Attack Scenario:
SameSite is the only wall. A hostile page on any origin (e.g. a compromised third-party site the owner visits) attempts `fetch("https://quotetotax.com/api/invoices/{id}/status", { method: "POST", credentials: "include", … })`. With `SameSite=lax` the browser withholds the cookie today, so the request arrives unauthenticated and 401s. The finding is the **missing second layer**: any future regression to cookie attributes (a `None` cookie for a new integration, a subdomain-set cookie, a legacy UA), a subdomain takeover serving same-site content, or a browser quirk removes the only control — there is no origin check to fall back on for app routes (only `/api/auth/*` has one).

Impact:
Session-riding (CSRF) on every app mutation — status changes, settings, email/SMS sends, client data — if the cookie SameSite wall fails. Defence-in-depth gap rather than a live exploit today — Low per §29 (exploitation requires an additional failure).

Reproduction / Test:
Live cross-origin POST from an attacker page: **Not Executed — Production Safety Restriction** (would require an authenticated victim session). Safe regression: unit tests over the origin helper (same-origin / foreign / null / absent / APP_URL / dev-LAN cases) + local adversarial probe (below, post-fix). Pre-fix reasoning: `isTrustedWriteOrigin("https://evil.example", …)` has no server-side consumer to reject it anywhere in `src/`.

Root Cause:
CSRF defence was inherited implicitly from one cookie attribute instead of being modelled explicitly at the request boundary; the app-API layer never grew the origin check that Better Auth applies to its own routes. Content-type discipline drifted the same way (no shared fetch defaults).

Recommended Fix:
1. Origin allow-list check at the proxy for unsafe methods (Edge-cheap, one place, mirrors `buildCsp`'s pure-function pattern): reject when `Origin` present and ≠ request origin/APP_URL; allow absent `Origin` (server-to-server) — Stripe webhooks (`stripe/route.ts`), `/api/cron/sweep` (secret), `/api/v1` API-key clients must keep working.
2. `clientApi` defaults `Content-Type: application/json` for string bodies (fixes the accidental `text/plain` class).
3. Content-Type enforcement in `readJson`: **deferred** — threat covered by (1); caller sweep cost high (see evidence).

Regression Test:
`tests/unit/origin-check.test.ts` (origin matrix incl. dev-LAN + forwarded-host), `tests/unit/client-api.test.ts` (header default, FormData untouched), local adversarial re-test: `curl -X POST -H "Origin: https://evil.example" …` → 403.

Verification:
Post-fix local probe (executed, see Safety-gate log); suite green; `grep -rn "get(\"origin\")" src/proxy.ts` shows the check wired before `NextResponse.next`.

---

### [Low] State-changing GET — `/api/recurring-invoices/sweep` writes calendar events on GET

Status: **Fixed** (2026-09-24). Applied: route now exports `POST` only (GET removed); sole caller `Dashboard.tsx:70` switched to `clientApi(…, { method: "POST", signal })`. Cross-check: the repo-wide scan for GET handlers containing Prisma writes/sweeps now yields only `cron/sweep` (CRON_SECRET-gated, documented idempotent). Regression: origin-check tests cover the POST path; route shape verified by typecheck (GET export removed).

Risk:
`GET /api/recurring-invoices/sweep` calls `sweepRecurringInvoices` (`recurring-invoices.ts:453+`), which **creates** `CalendarEvent` reminder rows (`:493-499`) before returning its read payload. GET requests carry `SameSite=lax` cookies on top-level cross-site navigations — the exact case SameSite=lax does **not** block — so a crafted link/redirect to this URL executes the write in the victim's session.

Affected Area:
- `src/app/api/recurring-invoices/sweep/route.ts:7-16` — `export async function GET` → `requireOrg` → `authorizeOrg(..., "invoice:update")` → `sweepRecurringInvoices`
- `src/server/recurring-invoices.ts:453-499+` — reads due recurrings, creates missing `[Recurring]` calendar events (existence-checked, then `create`)
- `src/components/dashboard/Dashboard.tsx:70` — sole caller (`clientApi("/api/recurring-invoices/sweep", { signal })` = GET)
- Scan evidence: full sweep of all `route.ts` files for GET handlers containing `.create(|.update(|.delete(|$executeRaw|sweep*` returns exactly two files — this route and `cron/sweep`

Evidence:
Route + DAO quoted above; caller grep shows a single consumer. Better Auth's own middleware explicitly **skips** GET (`origin-check.mjs:44` — `if (method === "GET" …) return`), confirming GETs get no CSRF protection from the auth layer either.

Attack Scenario:
Attacker sends the owner a link (or embeds `<a href>`/redirect) to `https://quotetotax.com/api/recurring-invoices/sweep`. The browser attaches the `lax` session cookie on top-level GET navigation; the route authorises via the DB session and creates any missing calendar reminders. Repeatable; the write itself is idempotent (existence check at `:485-491`).

Impact:
Unwanted state change from a GET (design-level CSRF exposure); impact bounded to duplicate-proof calendar reminder creation — Low per §29. The pattern (writes on GET) is the real risk: future edits to the DAO could add non-idempotent writes behind the same method.

Reproduction / Test:
Live navigation PoC: **Not Executed — Production Safety Restriction** (needs a signed-in session). Safe regression: route exports POST only (type-level: no `GET` export — Next 405s), dashboard caller asserted `method: "POST"`.

Root Cause:
The endpoint fuses a dashboard **read** (due/upcoming lists) with a **lazy write** (reminder backfill) and was exposed with the method the read path wanted; SameSite-lax's top-level-GET carve-out makes any write-on-GET a CSRF hole regardless of idempotency.

Recommended Fix:
Switch the route to POST (single caller — trivial) so the write rides the method class that (a) SameSite=lax never sends cross-site and (b) the new proxy origin check inspects. Alternative (not taken): split read vs write into GET + POST.

Regression Test:
Route shape (POST-only) enforced by the compiler once `GET` is removed; dashboard call-site covered by the existing Dashboard tests if present; origin-check tests confirm POST-with-cross-origin → 403.

Verification:
Re-run the GET-mutation scan → only `cron/sweep` remains; suite green.

---

### [Low] Stripe return URLs built from the unvalidated `Origin` header

Status: **Fixed** (2026-09-24). Applied: `successUrl`/`cancelUrl` now derive from `env.appUrl` (canonical, server-configured) instead of the request `Origin` header; the `origin` read is deleted from the route. Regression: `tests/unit/stripe-return-url.test.ts` over the extracted pure builder.

Risk:
```ts
const origin = req.headers.get("origin") ?? req.nextUrl.origin;
const successUrl = `${origin}/portal/invoices/${invoiceId}?paid=1`;
```
The `Origin` header on a request is client-controlled for non-browser clients and reflects the *fetching* page's origin for browsers — it is not a trust signal for where Stripe should send the customer after payment.

Affected Area:
- `src/app/api/invoices/[id]/pay/route.ts:104-106` → passed into `createCheckoutSession({ successUrl, cancelUrl, … })` (`:108-121`)

Evidence:
Code quoted above; `createCheckoutSession` (Stripe Checkout) accepts arbitrary absolute `success_url`/`cancel_url` — Stripe validates URL *shape*, not app ownership. No same-origin/referrer validation occurs between the header read and the Stripe call.

Attack Scenario:
An attacker with a portal session (their own, or a stolen `qtt.portal-session` cookie) POSTs `/api/invoices/{id}/pay` with a forged `Origin: https://pay-lookalike.example`. The Checkout session is created with attacker-controlled success/cancel URLs; after paying (or cancelling), Stripe redirects the customer to the attacker's page — a high-credibility phishing hop immediately after a real payment flow ("session expired, re-enter card details").

Impact:
Post-payment redirect hijack / phishing off a trusted payment journey; requires a portal session to mint the session — Low per §29.

Reproduction / Test:
Live Checkout creation with forged Origin: **Not Executed — Production Safety Restriction** (touches payment provider). Safe regression: unit test — builder always emits `env.appUrl` origin regardless of input; header-forgery case has no effect.

Root Cause:
`Origin` was treated as "the app's public URL" convenience instead of an untrusted request header; `APP_URL` already exists as the canonical source (`env.ts`).

Recommended Fix:
Derive both URLs from `env.appUrl` (dev default `http://localhost:3000` is Stripe-safe).

Regression Test:
`tests/unit/stripe-return-url.test.ts` — output origin === `env.appUrl` for hostile/absent input variants.

Verification:
Route no longer reads `origin`; tests green.

---

### [Informational] `window.open(..., "_blank")` without `noopener,noreferrer` (×3)

Status: **Fixed** (2026-09-24). Applied: all three call sites now pass `"noopener,noreferrer"` as the features argument (matching the 13 sites that already did). Regression: covered by suite (behavioural value; grep assertion documented in Verification).

Risk:
Unlike `<a target="_blank">` (which defaults to `noopener` in modern browsers), `window.open(url, "_blank")` **keeps** `window.opener` unless `noopener` is passed. The three sites open same-origin API URLs today, so the practical exposure is nil *unless* such a URL ever open-redirects or serves attacker-influenced content — then the opened tab can navigate the opener (`opener.location = …`), i.e. reverse tabnabbing.

Affected Area:
- `src/components/purchase-orders/PoDetail.tsx:339` — `window.open(\`/api/purchase-orders/${poId}/pdf\`, "_blank")`
- `src/components/certificates/CertificateDetailPage.tsx:186` — `window.open(\`/api/certificates/${id}/download\`, "_blank")`
- `src/components/quote/FloorPlanStep.tsx:177` — `window.open(\`/api/quotations/${id}/floor-plan/export\`, "_blank")`
- Contrast: 13 other `window.open` sites already pass `"noopener,noreferrer"` (grep inventory); both `<a target="_blank">` anchors (`FloorPlanPreview.tsx:68-71`, `StripeSection.tsx:248-251`) already carry `rel="noopener noreferrer"`

Evidence:
Grep inventory quoted; spec/behaviour: HTML "noopener" default applies to `target=_blank` *anchors*, not to `window.open` feature strings.

Attack Scenario:
Theoretical: a future open-redirect (or content injection) on one of these download URLs lets the opened page run `window.opener.location = "https://phish"` — victim believes they're still on the app.

Impact:
Reverse-tabnabbing enabler only; current targets are `Content-Disposition`/nosniff download endpoints — Informational per §29.

Reproduction / Test:
Static. Safe regression: grep `window.open` lines all contain `noopener`.

Root Cause:
Call sites copied an older snippet without the features argument while sibling sites were updated.

Recommended Fix:
Add `"noopener,noreferrer"` (also `noreferrer` to avoid leaking the app path as `Referer` on the download request — harmless but consistent with the other 13).

Regression Test:
Repo grep (documented in Verification); optional lint rule later.

Verification:
`grep -n 'window.open' src/ | grep -v noopener` → empty.

---

### [Informational] Missing `Cross-Origin-Opener-Policy`; `X-XSS-Protection` unset

Status: **Fixed** (2026-09-24). Applied: `next.config.ts` security headers gain `Cross-Origin-Opener-Policy: same-origin` and `X-XSS-Protection: 0` (explicit opt-out of the legacy IE/Edge auditor, per current browser-vendor guidance). Regression: `tests/unit/security-headers.test.ts` asserts both via `config.headers()`.

Risk:
Static header set (`next.config.ts:6-20`) covers HSTS (prod), `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Resource-Policy` — but not COOP. Without COOP the page stays in a cross-origin browsing-context group with whatever opened it (window.opener side-channels, `window.open` cross-origin races). `X-XSS-Protection` is absent — modern browsers ignore it, legacy engines default inconsistently; the current recommendation is to set it to `0` explicitly.

Affected Area:
- `next.config.ts:6-20` — `securityHeaders` array applied to `/:path*` (`:57-59`)

Evidence:
Array quoted (six headers, no COOP, no `X-XSS-Protection`). CSP separately carries `frame-ancestors 'none'` (`csp.ts:48`) so clickjacking is double-covered; COOP is the gap.

Attack Scenario:
No direct exploit — hardening gap. COOP `same-origin` severs cross-origin `window.opener`/`postMessage` reachability at the browsing-context level, complementing the per-call-site noopener fix (BS-05).

Impact:
Missing defence-in-depth header — Informational per §29.

Reproduction / Test:
Static; local header inspection post-fix (safety-gate log).

Root Cause:
Header set predates COOP awareness; `X-XSS-Protection` never added because modern browsers deprecated it — leaving legacy defaults unmanaged.

Recommended Fix:
Add both headers to the static array (HSTS stays prod-gated for the documented dev-cache reason).

Regression Test:
`tests/unit/security-headers.test.ts` — `headers()` includes COOP + `X-XSS-Protection: 0`; nosniff/XFO/Referrer/Permissions/CORP still present; HSTS absent under test (`NODE_ENV !== production`).

Verification:
Local `curl -I` on dev server shows the new headers; tests green.

---

### [Informational] No CSP violation reporting

Status: **Deferred (documented)** — operator decision required, not implemented in this pass.

Risk:
Production CSP (`strict-dynamic` + nonce) fails closed silently: a broken inline script, a missed nonce on a new third-party integration, or an over-narrow `connect-src` shows up as console noise a user may never report. No `report-uri`/`Reporting-Endpoints`/`report-to` directives exist anywhere (`src/lib/csp.ts`, `next.config.ts` — grep negative).

Affected Area: `src/lib/csp.ts:36-50`; `src/proxy.ts:49-51`.

Evidence: CSP builder quoted — final directive list has no reporting endpoint; no `/api/csp-report` (or similar) route exists.

Attack Scenario: n/a (observability gap, not an exploit path).

Impact: Slower detection of CSP regressions; violations invisible in Railway/GlitchTip — Informational.

Reproduction / Test: Static.

Root Cause: Reporting was never wired; building it requires a new **unauthenticated** POST endpoint (size-capped, log-only) plus `Reporting-Endpoints` header — a new (small) attack surface that needs its own review.

Recommended Fix (if operator wants it): `Reporting-Endpoints: csp-endpoint="/api/csp-report"` + `report-to csp-endpoint` in the CSP + a rate-limited, body-capped endpoint that `log()`s violations without echoing payloads. Defer until a real CSP breakage motivates it.

Regression Test: n/a while deferred.

Verification: n/a while deferred.

---

### [Informational] Trusted Types not deployed

Status: **Deferred (documented)** — hardening opportunity, out of scope for this pass.

Risk: Even with zero raw-HTML sinks today (§10/§11 sweeps), a future `innerHTML`/`insertAdjacentHTML` mistake is only stopped by CSP script-src — Trusted Types (`require-trusted-types-for 'script'`) would additionally make unsafe DOM sinks throw at runtime.

Affected Area: `src/lib/csp.ts` (no `require-trusted-types-for` / `trusted-types` directives).

Evidence: CSP builder quoted; no `trusted-types` usage in `src/` (grep negative); no DOMPurify/sanitiser dependency (not needed under current sinks).

Attack Scenario: n/a (defence-in-depth for *future* code).

Impact: DOM-XSS blast-radius reduction absent — Informational.

Reproduction / Test: Static.

Root Cause: Not yet adopted; requires sink-by-sink audit + rollout via Report-Only first (Next/React/Turnstile/Stripe interactions must be verified).

Recommended Fix: Long-term: add `Content-Security-Policy-Report-Only: require-trusted-types-for 'script'; trusted-types …` in a staging pass, triage violations, then promote. Not in this pass.

Regression Test: n/a while deferred.

Verification: n/a while deferred.

---

## Verified-clean inventory (§11 checklist)

Traced with file evidence; "clean" means a control was found and its data flow verified — not merely the absence of a grep hit.

| Control / class | Verdict | Evidence |
|---|---|---|
| **Content Security Policy** | Clean (F20/BS-07/BS-08 caveats) | Per-request nonce built on the Edge (`proxy.ts:14-18,42-47`) via pure `buildCsp` (`csp.ts:20-51`); prod `script-src 'self' 'nonce-…' 'strict-dynamic' …` drops `unsafe-inline`/`unsafe-eval`; dev keeps them for Turbopack HMR (documented); `default-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`; `frame-src` only Cloudflare Turnstile + Stripe; `connect-src` = self + Turnstile + Stripe + optional Sentry origin; `style-src 'unsafe-inline'` accepted (F20); root layout `await headers()` keeps Next nonce attachment alive (`layout.tsx:41`); no static CSP in `next.config.ts` (comment `:3-5`); unit tests `tests/unit/csp.test.ts` + `adversarial-edge-cases.test.ts` §13 |
| **X-Content-Type-Options** | Clean | Static `nosniff` on `/:path*` (`next.config.ts:12`) + per-response on every file-serving route (logo `:69`, cert download `:35`, receipts `:25`, floor-plan `:62`, attachments `:34` — §10 F21 fixed); uploads MIME+magic-byte allowlisted, no SVG path (§10) |
| **Referrer-Policy** | Clean | `strict-origin-when-cross-origin` site-wide (`next.config.ts:14`) — cross-origin receives origin only, so capability URLs (`/s/[token]`, portal magic links, `/api/share/*`) never leak paths/tokens in `Referer`; no `rel="noreferrer"`-less external anchors (only 2 external anchors exist, both `noopener noreferrer`) |
| **Permissions-Policy** | Clean | `camera=(), microphone=(), geolocation=(self), payment=(), usb=(), interest-cohort=()` (`next.config.ts:15-18`); geolocation `(self)` matches the deliberate GPS feature (`gps.ts:12` documents the pairing) |
| **frame-ancestors / X-Frame-Options** | Clean | Static `X-Frame-Options: DENY` (`next.config.ts:13`) **and** CSP `frame-ancestors 'none'` (`csp.ts:48`) — double-covered clickjacking; no legitimate embedding use-case |
| **Strict-Transport-Security** | Clean (prod) | `max-age=31536000; includeSubDomains` emitted only when `NODE_ENV === "production"` (`next.config.ts:9-11`) — dev-gated deliberately so browsers don't cache HSTS against localhost; `preload` not set (operator decision — see Open questions); `APP_URL`-http-in-prod warned at boot (`env.ts:22`) |
| **Secure cookies** | Clean | Better Auth `useSecureCookies: isHttps` where `isHttps = APP_URL.startsWith("https://")` (`auth.ts:136,219`); portal cookies `secure: env.appUrl.startsWith("https://")` (`portal/auth/verify/route.ts:51`, `:111`, `signout/route.ts:27`) — all three follow the same canonical-URL rule; http-in-prod is a loud boot warning |
| **HttpOnly cookies** | Clean | Better Auth default `httpOnly: true` (`node_modules/better-auth/dist/cookies/index.mjs:37`); portal cookies set `httpOnly: true` explicitly (verify `:50`, request-link `:110`, signout `:25`); no `document.cookie` reads anywhere in `src/` (grep negative — session state never touched from JS); `localStorage` holds only UI prefs (`CookieBanner`, `SessionWarningBanner`) — no tokens |
| **SameSite settings** | Clean | Better Auth `cookieSameSite: "lax"` (`auth.ts:218`); portal `sameSite: "lax"` (all three setters) — both rails consistent; **residual:** same-site (subdomain) attackers are outside SameSite's protection → covered by BS-02's origin check |
| **CSRF protection** | Clean post-BS-01/02/03 | Layered: (1) `SameSite=lax` on both cookie rails; (2) Better Auth origin-check + fetch-metadata form CSRF on `/api/auth/*` (default-on — `disableCSRFCheck`/`disableOriginCheck` absent from `auth.ts`; package source `origin-check.mjs:43-153`); (3) **new** proxy origin check on all unsafe methods (BS-02); (4) no state-changing GETs remain outside the secret-gated cron (BS-03); `credential: include` cross-origin reads impossible (no ACAO) |
| **CORS configuration** | Clean | Zero `Access-Control-Allow-*` / `Access-Control-Expose-*` headers and zero `OPTIONS` handlers in `src/` (greps negative) → same-origin policy default: browsers receive no CORS grant, so cross-origin reads (and credentialed reads — which also need `Allow-Credentials: true` + a non-wildcard origin) are impossible; no wildcard origins anywhere; `next.config.ts` `allowedDevOrigins` affects only the dev-server same-origin *enforcement* (Next dev feature), not response headers |
| **Origin checking** | Fixed (BS-01/02/04) | Proxy: unsafe-method `Origin` allow-list (new); Better Auth: `trustedOrigins` http-twin now prod-gated (BS-01); Stripe URLs no longer derived from `Origin` (BS-04); `x-request-id` still UUID-gated (`proxy.ts:27-29`) so logs can't be poisoned |
| **Clickjacking protection** | Clean | XFO DENY + `frame-ancestors 'none'` (rows above); COOP added (BS-06) |
| **DOM sanitisation / dangerous HTML rendering** | Clean (carry §10) | Zero `dangerouslySetInnerHTML` / `innerHTML=` / `document.write` / `eval` / `new Function` in `src/` (re-verified this pass); markdown via `react-markdown@10.1.0` + `remark-gfm` **without** `rehype-raw` (`MarkdownRenderer.tsx:3-15`, `package.json` — raw HTML in markdown is not rendered; no rehype-raw/DOMPurify dependency exists *and none is needed* under this config); email HTML escaped before autolinking (`email-transport.ts:165-179`, `email-templates.ts:8-15`); uploads nosniff + no SVG (§10); AI output schema-validated + human-reviewed (§15 controls) |
| **Unsafe URL handling** | Fixed (BS-04/05) + clean | Post-BS-05 every `window.open` passes `noopener,noreferrer` (16/16 sites); both `target="_blank"` anchors have `rel="noopener noreferrer"`; zero external user-URL `<a href>` sinks (§10 verified — the only external anchors are `dashboard.stripe.com` literal + local blob URLs); `safeNext` (`signin/page.tsx:240-246`) rejects non-`/`, `//`, `/\` values so `?next=` can't open-redirect (verified: protocol-relative and backslash forms fall back to `/dashboard`); proxy `?next` carries `pathname` only (`proxy.ts:90-91`); WhatsApp links build `wa.me` URLs from `toE164` numbers with `encodeURIComponent` |
| **Third-party scripts** | Clean | Full inventory: **Turnstile** — `createElement("script")` with `src=https://challenges.cloudflare.com/…` (`TurnstileWidget.tsx:62`), allowed by prod CSP via host allow-list + `strict-dynamic` propagation from nonce'd React code, and by dev via explicit host; frames allowed only for `challenges.cloudflare.com` + `*.stripe.com`. **Stripe** — no `stripe.js` `<script>` in app code; Checkout is a top-level redirect; `connect-src`/`frame-src` scoped as above. **Sentry/GlitchTip** — `@sentry/nextjs` bundled (no CDN script); DSN origin auto-added to `connect-src` (`csp.ts:26-34`). **Fonts** — `next/font/google` self-hosts at build (`layout.tsx:3`) so `font-src 'self'` holds — no `fonts.gstatic.com` needed. **No analytics/gtag/tag managers** (grep negative). Every third-party origin in play is enumerated in the CSP |
| **postMessage / window messaging** | Clean | Zero `postMessage` / `addEventListener("message")` / `onmessage` in `src/` (grep negative) — no message-boundary to validate |
| **Token leakage to storage** | Clean | Session = httpOnly cookies only (row above); `localStorage` = two UI-dismissal flags; `clientApi` never persists tokens; `log.ts:13` redacts `cookie`/`token`/`secret`/… keys from logs |
| **State-changing GETs** | Fixed (BS-03) | Full scan of every `route.ts` GET export for Prisma writes/`$executeRaw`/sweep calls: only `cron/sweep` (CRON_SECRET + `secretsEqual`, `cron/sweep/route.ts:19-41`) and (pre-fix) `recurring-invoices/sweep`; OAuth/verify-email GETs are token-validated (A-03 carries the state-comparison gap); import provider callbacks are GET but state/`code` gated (A-03 cross-ref) |
| **HSTS/preload, CSP reporting, Trusted Types** | Deferred | BS-06 fixed COOP/X-XSS; BS-07/BS-08 documented above; HSTS `preload` = operator decision (Open questions) |

## Safety-gate log (§0)

- Static analysis + package-source reads only (`better-auth` origin-check/trusted-origins/cookies — local `node_modules`).
- Read-only greps/scans across `src/`, `tests/`, `next.config.ts`; git usage read-only (`git status`, `git log`).
- No production HTTP requests; no config/env/secret changes; no secret values printed.
- Attack-class probes (cross-site POST with victim cookie, forged-Origin Checkout mint, http-origin auth POST, reverse-tabnabbing demo): **Not Executed — Production Safety Restriction**.
- Report-collection pass: no application code modified at collection time.
- Fix pass (2026-09-24, user-approved full pass): application code modified for BS-01…BS-06 only; gates `lint → typecheck → test` run after fixes; local adversarial re-test permitted (dev server, no auth secrets): cross-origin `POST` with `Origin: https://evil.example` → **403**; same-origin POST → passes to the route (executed post-fix, recorded in the fix commit notes).
- BS-07/BS-08: no code written (deferred by design — see findings).

## Open questions

1. **OQ-1:** Should HSTS gain `preload`? Requires `includeSubDomains` (present) + domain submission via hstspreload.org and an operator commitment to HTTPS forever; app is HTTPS-only in prod but the root apex behaviour is host-controlled. Operator decision.
2. **OQ-2:** Does the host/CDN (Railway edge) add any headers of its own (e.g. its own HSTS/CSP) that could conflict or duplicate? Not inspectable from the repo — passive header check against prod **by the operator** would settle it (agent: Not Executed — Production Safety Restriction).
3. **OQ-3 (BS-07):** Is CSP violation reporting worth the new unauthenticated endpoint? Decision deferred to operator.
4. **OQ-4 (BS-08):** Trusted Types rollout plan — staging Report-Only pass before promotion?
5. **OQ-5:** `readJson` Content-Type enforcement — revisit only if the origin check is ever relaxed; would need the ~15 string-body callers migrated (inventory captured in BS-02 evidence).

## Operator actions

1. ~~Decide fixes~~ **Done** — BS-01…BS-06 implemented 2026-09-24 (user approved full pass); gates run post-fix; BS-07/BS-08 documented as deferred.
2. Optional post-deploy verification: `curl -I https://quotetotax.com/` and confirm COOP/`X-XSS-Protection`/HSTS present (passive GET; operator-run).
3. OQ-1 (HSTS preload) and OQ-3/OQ-4 (CSP reporting, Trusted Types) — operator decisions, no code pending.
4. Carried unchanged: A-03 (OAuth state), F20 (`style-src unsafe-inline` accepted), F19 (dev bind), §5 deferred batch.
