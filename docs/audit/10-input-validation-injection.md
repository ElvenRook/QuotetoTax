# Section 10 — Input Validation and Injection Audit (QuotetoTax)

> Per `docs/Master Security Audit.md` §10 (lines 459–487), findings format §30, false-positive control §29/§31. Method: full sink sweep of `src/` (grep inventory of SQL/raw-query, `exec`/`spawn`/`eval`, HTML sinks, path/fs, header construction, `fetch` targets, `Object.assign`/merge, CSV builders, `href=` sinks, pagination parsers, body-size guards) followed by line-level reads of every candidate site; local execution of pure functions (`csvEscape`, `intParam`) via a temp script to confirm behaviour; library-source reads (nodemailer `mime-node` header handling) for transport-layer controls. Execution safety gate §0 observed: **no production HTTP requests, no config or secret changes, no secret values printed, no application code modified** — static analysis plus local pure-function tests only; attack-class payload probes against live endpoints marked *Not Executed — Production Safety Restriction*. Collected 2026-09-24 at `main` (`6899cd4`, dirty tree = `docs/session-state-2026-09-24.md` only). Suite baseline at collection **1503/111 green** (§9 fixes). **Fixes approved by user ("Make a plan, then implement all fixes") and applied 2026-09-24 — IV-01…IV-05 all Fixed; post-fix gates: lint ✅ · typecheck ✅ · test 1530/115 green (baseline + 27 new tests in `csv-escape`, `sms-schemas`, `request-size`, `ics`). Committed + pushed `773d3d0` same day (gitleaks clean).**

Covers §10's checklist: SQL injection, NoSQL injection, command injection, shell injection, template injection, HTML injection, stored/reflected/DOM XSS, LDAP/XPath (N/A), CSV/formula injection, path traversal, unsafe file paths, SSRF, header injection, CRLF injection, deserialisation, prototype pollution — plus server-side (not browser-only) allow-list validation and maximum-size constraints. Builds on §5 (**A-01…A-14**), §6 (**R-01…R-14**), §7 (**M-01…M-07**), §8 (**D-01…D-07**) and §9 (**AP-01…AP-06**) — those are cross-referenced, not re-proven.

## Findings register

| ID | Severity | Finding | Affected area | Status | Exploitability | Impact |
|---|---|---|---|---|---|---|
| IV-01 | Low | **CSV/formula injection** — no escaper neutralises leading `=`/`+`/`-`/`@`/tab/CR; `csvEscape` and all hand-rolled escapes only fix quote/comma/newline structure | `src/lib/csv.ts`, `src/lib/import-engine/*` (×3), `src/server/cis.ts`, `mileage.ts`, `time-tracking.ts`, `floor-plans.ts`, `self-assessment.ts`, `tax-pack.ts`, `src/lib/export/csv-export.ts` | **Fixed** | Authenticated in-tenant user who can set client names/notes/purpose/room names/notes (or import CSV content); victim opens exported CSV in Excel/LibreOffice | Formula/DDE execution or `HYPERLINK` phishing in the spreadsheet user's context; modern Excel warns on DDE but hyperlink-style payloads still render |
| IV-02 | Low | Unbounded pagination: `intParam` has **no max** option; `GET /api/recurring-invoices/{id}/invoices` passes `limit` straight to Prisma `take`/`skip` (the only list path that bypasses a clamping DAO); `certificates?expiringWithinDays=` = bare `Number()` → `NaN` → Invalid Date → 500 | `src/lib/query.ts:5-10`; `src/app/api/recurring-invoices/[id]/invoices/route.ts:24-34`; `src/app/api/certificates/route.ts:22-26` + `src/server/certificates.ts:518-523` | **Fixed** | Authenticated `invoice:read` / `certificate:read`; single request | Tenant-scoped resource consumption (full generated-invoice dump, response-size DoS); single-request 500 on NaN date |
| IV-03 | Low | SMS send routes: `shareUrl` is any `z.string().url()` (not same-origin), `quoteNumber`/`invoiceNumber` unbounded `z.string()`, `to` only length-checked (8–20 chars, not E.164) → arbitrary SMS content/URL to arbitrary numbers through the org's provider, oversized persisted `SmsRecord.body` | `src/app/api/quotations/[id]/sms/route.ts:10-15`; `src/app/api/invoices/[id]/sms/route.ts:10-15`; `src/server/sms-senders.ts:153,173,193`; `prisma/schema.prisma:1221` | **Fixed** (schema layer; OQ-4 DB length-limit still open) | Authenticated `quotations:send`/`invoices:send` (or stolen cookie, A-02); rate-limited 60/min per member (AP-03 baseline) | SMS phishing/smishing via trusted sender + brand; cost amplification bounded by rate limit; up to 2 MB (`readJson` cap) persisted per record |
| IV-04 | Low | Multipart `req.formData()` routes buffer the whole body before any size check; pre-checks depend on `Content-Length`, which chunked requests omit (proxy comment claims route handlers re-check chunked bodies — they do **not** for formData paths); `certificates/[id]/upload` even checks Content-Length *after* `formData()` | `src/app/api/receipts/route.ts:20`, `quotations/[id]/attachments/route.ts:52`, `quotations/[id]/floor-plan/route.ts:20`, `business/logo/route.ts:24-29`, `bank-imports/route.ts:20`, `certificates/[id]/upload/route.ts:27-44` (check order), `certificates/create/route.ts:23-48`; `src/proxy.ts:130-133` | **Fixed** (OQ-1/OQ-3 edge-capacity questions remain open) | Authenticated; rate-limited (AP-03); chunked transfer-encoding | Unbounded in-memory buffering per request → memory pressure/DoS on the single instance (A-09 context) |
| IV-05 | Informational | ICS export `icsEscape` escapes `\` `;` `,` `\n` but **not** `\r` — a CR in event title/notes splits the joined `\r\n` lines and can inject ICS properties into the downloaded file | `src/app/api/calendar/export/route.ts:84-90` (join at :68) | **Fixed** | Authenticated `calendar:read` to export; `calendar` write access to plant CR in a field; victim must import the `.ics` | Injected calendar properties (e.g. URL) in the importing client — theoretical, self-import most common path |
| A-03 (§5) | *(carried)* | Only `$executeRawUnsafe` sites in the app — 3 in `oauth.ts`, `?`-placeholder parameterised (no SQLi), but SQLite dialect fail-closed on PG and `state` value never compared | `src/server/oauth.ts:197,240,250` | Unchanged (user deferred §5 fixes) | n/a | Cross-reference only — §10 confirms parameterisation, not the state-comparison gap |
| AP-04 (§9) | *(carried, fixed)* | 26 formerly non-Zod JSON bodies — re-verified: request-body sweep `no_zod_request_body=0` still holds; every JSON route now `Schema.safeParse` | §9 report | Fixed §9 | n/a | New fields entering via widened spreads now blocked by schemas |
| AP-03/A-09 (§5/§9) | *(carried)* | In-memory single-instance rate limiters bound IV-03/IV-04 abuse rates | `rate-limit.ts` | Unchanged | n/a | Limits reset on redeploy; shared buckets |
| M-05 (§7) | *(carried)* | No RLS — tenant isolation app-layer only | All tenant queries | Unchanged | n/a | Cross-reference only |

---

### [Low] CSV/formula injection — no escaper neutralises spreadsheet formula prefixes

Status: **Fixed** (2026-09-24). Applied: `csvEscape` hardened with a number-aware formula guard (`/^[ \t\r]*[=+@-]/` + `!Number.isFinite(Number(field))` → `'` prefix, so `-12.34` stays numeric while `=cmd`/`-2+3`/`@SUM` are neutralised); all six hand-rolled sites (`csv-parser.toCsvString`, `templates.generateTemplateCsv`, `error-recovery.escapeCsvCell`, `cis.ts`, `mileage.ts`, `time-tracking.ts`) now route through it, `vat.ts` cells wrapped too, and the `floor-plans.test.ts` mirror replaced with a real import. Regression tests: `tests/unit/csv-escape.test.ts` (formula, numeric, phone, combined prefix+quote cases).

Risk:
Every CSV export path escapes *structure* (quotes/commas/newlines) but none neutralise *formula* prefixes. When a cell begins with `=`, `+`, `-`, `@`, tab, or CR, Excel/LibreOffice evaluate it as a formula on open. A team member (or anyone who can get text into an exported field — including via CSV import round-trips) can plant `=HYPERLINK("https://evil.example","Click to verify")` or a DDE payload in a client name, note, purpose, room name, etc.; when the owner/accountant exports and opens the CSV, the formula executes in *their* spreadsheet context.

Affected Area:
- `src/lib/csv.ts:6-11` — shared `csvEscape`: quotes only if `/[,"\n\r]/`, no formula-prefix handling (consumers: `floor-plans.ts:229-251`, `self-assessment.ts:962,1043`, `tax-pack.ts:35,46`, `src/lib/export/csv-export.ts:20` — YTD/quarter/generic exports)
- `src/lib/import-engine/csv-parser.ts:211-224` (`toCsvString`), `templates.ts:332`, `error-recovery.ts:107` — same pattern, hand-rolled
- `src/server/cis.ts:246,250` — hand-rolled `"${…replace(/"/g,'""')}"` for notes + client name
- `src/server/mileage.ts:447-452` — from/to/purpose/notes
- `src/server/time-tracking.ts:401,410` — notes
- `src/server/vat.ts:467-483` — **no escaping at all** (today's cells are dates/enums/numbers/system-generated refs — structurally safe only as long as no free-text field is ever added)

Evidence:
- Local pure-function execution (temp script, no server): `csvEscape("=cmd|'/C calc'!A0")` → `=cmd|'/C calc'!A0` (**not** neutralised); `csvEscape("@SUM(1+1)")` → unchanged; `csvEscape("+1234")` / `csvEscape("-2+3")` → unchanged. Neutralised = `false` for all.
- Source quoted above; OWASP CSV-injection class. Quote-wrapping does **not** help: Excel strips CSV quotes, then evaluates the inner `=…`.

Attack Scenario:
Authenticated user with `clients:write` (or any field-writing permission feeding an export) sets client name to `=HYPERLINK("https://phish.example/login","View invoice")`. Weeks later the owner runs the CIS or generic export, opens it in Excel, clicks the link. DDE-style payloads (`=cmd|'…'!A0`) additionally require bypassing Excel's modern DDE warning — hyperlink payloads need no bypass.

Impact:
Formula evaluation / credential-phishing in the spreadsheet user's context; at minimum untrusted-active-content in a file users treat as data. Not cross-tenant, not unauthenticated, requires the victim to open the file — Low per §29.

Reproduction / Test:
✅ Local: the temp-script outputs above. Live export-then-open in Excel: **Not Executed — Production Safety Restriction**. Safe regression: unit test asserting `csvEscape("=x")` starts with `'` (or tab) prefix and every hand-rolled site routes through one shared neutraliser.

Root Cause:
Escapers were written as CSV *serialisation* (structure correctness) without the second responsibility — spreadsheet *formula neutralisation* — and the pattern was copy-pasted into six hand-rolled sites instead of one hardened shared helper.

Recommended Fix:
1. Harden `csvEscape` (single source of truth): if the field starts with `=`, `+`, `-`, `@`, `\t`, or `\r`, prefix with `'` (or a tab) before/after quoting decisions; apply the same rule inside `toCsvString`, `templates.ts`, `error-recovery.ts`, `cis.ts`, `mileage.ts`, `time-tracking.ts` — ideally by deleting the hand-rolled copies and importing `csvEscape` everywhere.
2. Add a comment + regression tests so future exports can't reintroduce raw joins; optionally add a lint/grep sweep (`replace(/"/g, '""')` without neutraliser → flag).

Regression Test:
Proposed: `tests/unit/csv-escape.test.ts` — for each of `=`, `+`, `-`, `@`, `\t`, `\r` leading payloads, output cell is not evaluable (prefixed); structural cases (commas/quotes/newlines) still round-trip through a strict CSV parse.

Verification:
After fix: `grep -rn 'replace(/"/g' src/` returns only the shared helper; unit tests green.

---

### [Low] Uncapped `limit` on recurring-invoice generated list; NaN `expiringWithinDays` → 500

Status: **Fixed** (2026-09-24). Applied: `intParam` gained `opts.max` (clamp-down; NaN/below-min still fall back so existing callers are unchanged); recurring-generated route now `limit {min:1,max:100}` + `page {min:1,max:1_000_000}`; certificates route parses `expiringWithinDays` via `intParam(..., -1, {min:0,max:3650})` with sentinel `-1` → 400, and `take`/`skip` via `intParam` (no more bare `Number()` → NaN → 500). Regression tests: `tests/unit/security.test.ts` intParam max/sentinel cases.

Risk:
`intParam` documents "defensive" parsing but only enforces a **min** — there is no max. Every list DAO happens to clamp at 100 internally, so most routes are safe *by convention*; the one route that queries Prisma inline bypasses that convention. A reader can request the entire generated-invoice set (with full `INVOICE_INCLUDE` payload) in a single response. Separately, `certificates?expiringWithinDays=abc` → `Number("abc")` = `NaN` → `setDate(+NaN)` → Invalid Date reaches Prisma → thrown → 500.

Affected Area:
- `src/lib/query.ts:5-10` — `intParam(value, fallback, { min })` — **no `max`** (local run: `intParam('1000000',10,{min:1})` → `1000000`; `intParam('999999999',…)` → `999999999`)
- `src/app/api/recurring-invoices/[id]/invoices/route.ts:24-34` — `page`/`limit` from `intParam`, then `skip: (page-1)*limit, take: limit` **directly in the route** (contrast: `recurring-invoices.ts:403`, `invoices.ts:411`, `quotations-dashboard.ts:40`, `clients.ts:42`, `notifications.ts:126`, `certificates.ts:508`, `audit/route.ts:70` — all clamp ≤ 100)
- `src/app/api/certificates/route.ts:22-26` — `expiringWithinDays`/`take`/`skip` bare `Number()`; DAO clamps `take`/`skip` (AP-02 fix) but **not** `expiringWithinDays` (`certificates.ts:518-523` does `setDate(now + opts.expiringWithinDays)` unchecked)

Evidence:
- Local run of the exact `intParam` logic (temp script): pass-through of `1000000` and `999999999`; negatives/floats correctly fall back (min works, max doesn't exist).
- Side-by-side greps quoted above: 7 clamping sites vs 1 non-clamping consumer.
- Control flow for NaN: `Number("abc")` → `NaN` → `deadline.setDate(deadline.getDate() + NaN)` → `Invalid Date` → Prisma rejects → `handleApiError` → 500.

Attack Scenario:
Authenticated `invoice:read` member calls `GET /api/recurring-invoices/{id}/invoices?limit=1000000&page=1` — the route serialises every generated invoice for that template (own tenant) with full include graph in one response; repeat across templates/pages for response-size pressure. For certificates, any malformed `expiringWithinDays` is a trivial single-request 500 (availability nuisance, error-noise in Sentry).

Impact:
Tenant-scoped unrestricted resource consumption (same class AP-02 fixed elsewhere); unhandled-input 500. No cross-tenant data, no unauthenticated access — Low per §29.

Reproduction / Test:
✅ Local: `intParam` outputs above. Live `?limit=1000000` against the recurring route: **Not Executed — Production Safety Restriction**. Safe regression: unit test `intParam("999999", 10, { min:1, max:100 })` → `100`; route-level test asserting Prisma receives `take ≤ 100`.

Root Cause:
`intParam`'s API only models a lower bound, so "defensive parsing" was assumed complete; the recurring-generated route then trusted the helper instead of clamping at the Prisma call, and `expiringWithinDays` never went through `intParam` at all.

Recommended Fix:
1. Add `max` to `intParam` (`opts.max`, default `Number.MAX_SAFE_INTEGER` or require explicit); clamp in the recurring-generated route (`limit` max 100 to match every other list).
2. Route `expiringWithinDays` through `intParam(..., { min: 0, max: 3650 })` (or `Number.isInteger` guard → 422) before the DAO.
3. Sweep remaining bare `Number(query…)` sites (certificates take/skip already DAO-clamped but cleaner via `intParam` too).

Regression Test:
Proposed: extend `tests/unit/…` query-helper tests — max enforced, NaN/`expiringWithinDays` → 400/422 not 500, recurring route DAO-equivalent clamp asserted with a mocked `db.invoice.findMany` receiving `take ≤ 100`.

Verification:
`grep -n 'intParam' src/` shows max used at every numeric query site; no bare `Number(searchParams…)` remains; tests green.

---

### [Low] SMS send inputs allow arbitrary URL, unbounded text, and non-E.164 recipients

Status: **Fixed** (2026-09-24, schema layer). Applied: schemas extracted to `src/lib/validators.ts` (`sendQuoteSmsSchema`, `sendInvoiceSmsSchema`, `testSmsSchema`); `shareUrl` **removed entirely** — Zod strips it and both routes now always call `createShareLink` server-side (recommendation 1's stricter variant, chosen because the panels' client-minted URL is redundant); `quoteNumber`/`invoiceNumber` `.max(64)`; `totalPence` `.int().min(0)`; `to` normalised through `toE164` then checked against `/^\+?[1-9]\d{7,14}$/` (UK local format like `07700 900123` is normalised, garbage rejected). Deferred: OQ-4 Prisma `SmsRecord.body` column length (DB migration — not applied). Regression tests: `tests/unit/sms-schemas.test.ts` (8 cases incl. shareUrl-strip).

Risk:
`POST /api/{quotations,invoices}/{id}/sms` accept `shareUrl` as **any** URL — when supplied it is interpolated verbatim into the SMS body (`sms-senders.ts:153,173,193`) and sent to an attacker-chosen `to`. `quoteNumber`/`invoiceNumber` are unbounded strings (up to the 2 MB `readJson` cap), persisted into `SmsRecord.body` (Prisma `String` = unbounded TEXT) and pushed to the provider. `to` is only length-checked (8–20 chars) — not E.164-validated. This is the SMS-side analog of A-05 (email content/route control): an insider or stolen session can smish arbitrary numbers through the organisation's Twilio/sender identity.

Affected Area:
- `src/app/api/quotations/[id]/sms/route.ts:10-15,36-51` — schema + `shareUrl` passthrough
- `src/app/api/invoices/[id]/sms/route.ts:10-15,36-51` — same
- `src/server/sms-senders.ts:153,173,193` — body templates interpolate `invoiceNumber`/`quoteNumber`/`shareUrl` raw
- `prisma/schema.prisma:1220-1221` — `to` (comment says E.164, no enforcement), `body String` unbounded
- Mitigations in place: authz (`quotations:send`/`invoices:send`), rate limit 60/min per member (AP-03), `readJson` 2 MB streaming cap, in-memory breaker/retry on transport

Evidence:
- Route schemas quoted (`z.string().url().optional()`, `z.string().optional()`, `z.string().min(8).max(20)`); body templates quoted; no same-origin/`APP_URL` check, no `.max()` on the number fields, no `^\+?\d{7,15}$` on `to`.
- Grep confirms the only two `shareUrl` producers are these routes (client panels send it; absent → server creates a genuine share link).

Attack Scenario:
Stolen cookie (A-02 idle-timeout gap) or malicious team member POSTs `{"to":"+447700900123","shareUrl":"https://evil.example/qtt-login","quoteNumber":"INV… your parcel needs verification"}` — the victim receives a credible SMS from the business's sender containing an attacker URL, at up to 60/min. The oversized `quoteNumber` also writes a multi-MB row into `SmsRecord` (storage pressure, GDPR retention burden).

Impact:
Brand-abuse smishing + cost amplification (rate-limited) + unbounded text persistence. Authenticated-only, per-member rate-limited, no cross-tenant path — Low per §29 (A-05 remains the un-fixed email-side sibling).

Reproduction / Test:
Live SMS send: **Not Executed — Production Safety Restriction** (would cost money / message real numbers). Safe regression: schema unit tests — `shareUrl` not matching `APP_URL` origin → 422; `quoteNumber` > 64 chars → 422; `to` failing E.164 → 422.

Root Cause:
Schemas validate *shape* (URL-ish string, length band) rather than *policy* (same-origin link, bounded document number, E.164 recipient); the template layer interpolates without a second check.

Recommended Fix:
1. `shareUrl`: require same-origin as `env.appUrl` (or drop the parameter entirely and always generate the share link server-side — the client panels' supplied value should equal what `createShareLink` returns anyway).
2. `quoteNumber`/`invoiceNumber`: `.max(64)` (document numbers are ≤ ~30 chars).
3. `to`: refine with E.164 regex (`^\+[1-9]\d{7,14}$`) — align with `src/lib/phone.ts` `toE164`.
4. `SmsRecord.body`: Prisma `@db.Text` with app-level max (or column `String(2048)` equivalent) as defence in depth.

Regression Test:
Proposed schema tests (3 cases above) + a body-builder test asserting foreign-origin `shareUrl` never reaches `transport.send`.

Verification:
Route schemas grepped for `.max(`/origin refine; tests green; optional: `smsRecord` max-length constraint applied via migration.

---

### [Low] Multipart uploads buffer fully before size enforcement; Content-Length pre-checks bypassable and sometimes misplaced

Status: **Fixed** (2026-09-24). Applied: new `requireContentLength(req, maxBytes)` helper in `src/server/api-utils.ts` (411 missing/empty header, 413 oversize or non-numeric) called **before** `formData()` in all 8 multipart routes with per-route caps (logo 2MB+64K, attachments 10×2MB+1MB, floor-plan 20MB+64K, receipts 10MB+64K, tax-quarters 12MB, bank-imports 5MB+64K, cert upload 10MB+64K with the check **moved above** `formData()`, cert create 20MB+64K); chunked uploads without Content-Length are now rejected at the boundary (browsers always send it for FormData, so legit clients unaffected) and post-read `file.size`/`buffer.length` checks remain as the source of truth. **OQ-2 resolved:** `proxy.ts` now exempts `multipart/form-data` from the global 2MB Content-Length cap (previously 413'd legitimate 10–20MB uploads) and the comment is corrected. Certificates/create multipart metadata also now validated with `certificateCreateSchema` (fold-in of the raw `form.get()` gap noted during implementation). Regression tests: `tests/unit/request-size.test.ts` (411/413/boundary). Deferred: OQ-1 (Next formData internal cap) and OQ-3 (edge chunked capacity) remain environment questions.

Risk:
`req.formData()` parses the entire multipart body before route code can inspect anything. The declared defence-in-depth (`Content-Length` pre-check) is skipped entirely by chunked transfer-encoding (no `Content-Length` header), and `src/proxy.ts:130-133` explicitly *documents* that "chunked bodies get the same 2 MB cap in the route handlers themselves" — which is true for `readJson` (streaming guard, `api-utils.ts:60-74`) but **false for every formData path**: none streams, none re-checks byte count before parse. One route checks Content-Length *after* `formData()` has already buffered (dead check). Post-parse `file.size` checks then reject the file — after the memory has already been consumed.

Affected Area:
- `src/app/api/receipts/route.ts:20-30` — no Content-Length check; `formData()` first; `file.size` after
- `src/app/api/quotations/[id]/attachments/route.ts:52-65` — same (10 files × loop, each buffered)
- `src/app/api/quotations/[id]/floor-plan/route.ts:20-26` — same; size check lives in DAO (`floor-plans.ts:336`) even later
- `src/app/api/bank-imports/route.ts:20-32` — same; 5 MB `file.size` after parse
- `src/app/api/business/logo/route.ts:24-33` — correct *order* (check at :24, `formData` at :29) but header-spoofable via chunked (absent → `Number(… ?? "0")` = 0 → passes)
- `src/app/api/certificates/[id]/upload/route.ts:27-44` — **`formData()` at :27, Content-Length check at :34** — comment claims "before buffering"; check runs after full parse (only the post-read `buffer.length` check at :42 remains meaningful)
- `src/app/api/certificates/create/route.ts:23-48` — multipart branch: no pre-check; `arrayBuffer()` then size check inside `uploadCertificate` (`certificates.ts:568`)
- `src/app/api/tax-quarters/[id]/expenses/[expenseId]/receipt/route.ts:29-41` — correct order + post-read check (best of the set, still chunked-bypassable pre-check)
- `src/proxy.ts:130-133` — the 2 MB Content-Length guard (chunked → 0 → pass) and the inaccurate comment

Evidence:
- Order-of-operations reads quoted above (line numbers exact).
- `readJson` contrast: streaming reader cancels at >2 MB even without Content-Length (`api-utils.ts:60-74`) — the correct pattern formData paths lack.
- Side observation (functional, see Open Questions): proxy rejects **any** request with `Content-Length > 2 MB` globally (:133, runs before the `/api` early-return at :57) — which appears to contradict the 10–20 MB allowances in receipt/cert/floor-plan routes for non-chunked clients.

Attack Scenario:
Authenticated member (rate-limited 60/min on most of these routes post-AP-03) streams a chunked multipart body of e.g. 500 MB to `/api/receipts` (no pre-check at all). Next buffers it via `formData()`; only after full parse does the 10 MB `file.size` check reject. N concurrent requests → memory pressure on the single Railway instance → GC thrash/container OOM (A-09 single-instance context; resets on redeploy).

Impact:
Unrestricted resource consumption *before* the documented limit applies; potential availability impact on the shared instance. Authenticated + rate-limited, per-request rather than persistent — Low per §29.

Reproduction / Test:
Live chunked oversize upload: **Not Executed — Production Safety Restriction**. Safe regression: unit/integration test with a mocked request whose headers omit Content-Length and whose body exceeds the route cap → 413 *without* full buffering (or framework-level cap asserted); order test for cert upload (check must precede `formData()`).

Root Cause:
Two independent issues: (1) size enforcement designed around a header the attacker controls the presence of, (2) `formData()` as an all-or-nothing parse with no streaming guard equivalent to `readJson`; plus one copy-paste ordering bug and an inaccurate proxy comment that masked the gap during review.

Recommended Fix:
1. Pre-check Content-Length **and** treat absence as "must stream": for multipart, either enforce a hard cap before parse (reject missing Content-Length on upload routes, or wrap with a byte-counting Transform) — rejecting chunked is acceptable here because browsers always send Content-Length for `FormData`.
2. Fix cert-upload check order (move :34-37 above :27).
3. Correct the `proxy.ts:133` comment; decide whether the global 2 MB proxy cap should exempt upload routes (see OQ-2 — it may be breaking legitimate >2 MB uploads today).
4. Consider Next's built-in formData limits if/when confirmed (OQ-1).

Regression Test:
Proposed: per-route test — chunked/no-Content-Length oversize → 413 at pre-check; Content-Length-oversize → 413; boundary-size (2 MB+1) behaves per documented route cap; cert-upload ordering asserted.

Verification:
`grep -n 'formData()' src/app/api` cross-referenced with a Content-Length check on an earlier line in each file; comment corrected; tests green.

---

### [Informational] ICS export does not escape carriage returns

Status: **Fixed** (2026-09-24). Applied: `icsEscape` extracted to `src/lib/ics.ts` with newline normalisation **first** (`/\r\n|\r|\n/g → "\n"`, then escape `\`, `;`, `,`, then fold `\n` → literal `\n`) — output can never contain a raw CR; the calendar export route imports the shared helper. Regression tests: `tests/unit/ics.test.ts` (CR/CRLF/mixed-endings cases assert no raw `\r`).

Risk:
`icsEscape` (`calendar/export/route.ts:84-90`) escapes backslash, semicolon, comma, and `\n` — but a lone `\r` (or the CR of a CRLF inside a field) passes through. Lines are then `join`ed with `\r\n` (:68), so a CR in `SUMMARY`/`DESCRIPTION` (event title/notes, quotation title/status notes) terminates the physical line early; the remainder is parsed as new ICS properties/lines by the importing calendar app.

Affected Area:
- `src/app/api/calendar/export/route.ts:61-62` (fields), :68 (`join("\r\n")`), :84-90 (`icsEscape` — no `\r` handling)
- Data sources: authenticated users' event titles/notes (`calendar.ts` create/update — `data.title`, `data.notes`), quotation titles

Evidence:
Function body quoted: `.replace(/\\/g,…).replace(/;/g,…).replace(/,/g,…).replace(/\n/g,"\\n")` — no `.replace(/\r/g,…)`. (Note: `\n` is escaped to the two-char sequence `\n` per RFC 5545 TEXT escaping; `\r` should be stripped or similarly neutralised.) Filename header path is **safe**: `fromDate`/`toDate` reach the filename only after `listCalendarItems` validates both via strict `parseISODate` (`calendar.ts:64-66` throws 400; regex `^(\d{4})-(\d{2})-(\d{2})$` — JS `$` does not allow trailing CR/LF) — no header injection there.

Attack Scenario:
Team member sets an event title containing `Meeting\rATTENDEE:evil@example.com\rURL:https://evil.example`. Owner clicks "Export calendar", imports the `.ics` into Outlook/Google — injected lines are interpreted per the importer's leniency.

Impact:
Property injection inside a file the victim chose to import; most realistic effect is a spoofed URL/attendee entry in their calendar. No server-side effect, no auth bypass — Informational per §29 (hardening opportunity, theoretical impact).

Reproduction / Test:
Local: string-level — join output containing a bare CR demonstrably splits the line (pure logic, safe). Import into a calendar app: **Not Executed — Production Safety Restriction**. Safe regression: `icsEscape("a\rb")` contains no raw `\r`.

Root Cause:
Escape list copied from the common `,; \n` triple without the CR half of the CRLF pair.

Recommended Fix:
Add `.replace(/\r/g, "")` (strip CR) to `icsEscape` — CR carries no legitimate meaning inside an ICS TEXT value once LF is escaped.

Regression Test:
Proposed: unit test — titles/notes with `\r`, `\r\n`, lone `\n` all produce output where every physical line is exactly the expected properties (no raw CR bytes).

Verification:
`grep -n 'icsEscape' src/app/api/calendar/export/route.ts` + tests green.

---

## Verified-clean inventory (§10 checklist)

Traced with file evidence; "clean" means a control was found and its data flow verified — not merely the absence of a grep hit.

| Class | Verdict | Evidence |
|---|---|---|
| **SQL injection** | Clean | Prisma query builder parameterises everything; the **only** raw sites in `src/` are 3× `$executeRawUnsafe` in `oauth.ts:197,240,250`, all `?`-placeholder + bound args (no string interpolation of input). Dialect/state issues = carried A-03, not SQLi. `.exec()` hits are `RegExp.exec` (`format.ts:42` literal-date regex; `client-auth.ts:201` constant cookie-name regex) |
| **NoSQL injection** | Clean (N/A) | PostgreSQL + Prisma only; no Mongo/operator-injection surface. Unknown JSON keys stripped by Zod `.strip` default on every route schema (AP-04 sweep `no_zod_request_body=0`) |
| **Command injection** | Clean | Zero `child_process`/`exec*`/`spawn*` in `src/` (hits only in `scripts/`, `tests/`, `start-app.mjs` — not request-reachable). Shell-looking `.exec` = RegExp (above) |
| **Shell injection** | Clean | Same as above — no shell invocation on request paths |
| **Template injection** | Clean | `fillTemplate` (`email-templates.ts:28-30`) = literal `{TOKEN}` regex replace, unknown tokens left untouched, no evaluation; no handlebars/ejs/pug/nunjucks/`<template>` engines in `package.json`; AI prompt/response paths Zod-validated (AP-04) |
| **HTML injection** | Clean | React text interpolation escapes by default; zero `dangerouslySetInnerHTML`/`innerHTML=`/`document.write` in `src/`; `textToHtml` (`email-transport.ts:165-179`) escapes `&<>"'` **before** autolinking, and only `http(s)` via `SAFE_URL_RE`; `escapeHtml` (`email-templates.ts:8-15`) for email HTML parts |
| **Stored XSS** | Clean | No raw-HTML sinks (above); uploads served with sniffed content-type + `X-Content-Type-Options: nosniff` (`logo/route.ts:71`, attachments, cert download); no SVG upload path (logo/attachments/receipts/floor-plans restrict to png/jpeg/webp via magic bytes — `sniff.ts`/inline sniffers) |
| **Reflected XSS** | Clean | API responses are JSON (`jsonOk`/`jsonError`); error paths return fixed messages or Zod fieldErrors — no request-value echo into HTML; pages are React-rendered |
| **DOM-based XSS** | Clean | No `document.write`/`innerHTML`/`eval` in client code; URL sinks: 46 `href={…}` hits all internal route templates with server-generated ids/paths, static nav items, `#`, or same-app API links (`FloorPlanPreview` `href={imageUrl}` = blob/object URL built locally); **zero** `href={website}`-style external user-URL anchors (grep negative); markdown rendered by `react-markdown@10.1.0` + `remark-gfm` **without** `rehype-raw` (raw HTML in markdown is not rendered — no rehype/sanitize/DOMPurify present *and not needed* under this configuration) |
| **LDAP injection** | N/A | No LDAP/AD in stack (grep negative) |
| **XPath injection** | N/A | No XPath/XML query surface (grep negative) |
| **CSV/formula injection** | **IV-01** (finding) | — |
| **Path traversal** | Clean | `assertSafePath` (`storage.ts:23-29`) = `path.resolve` + prefix + `path.sep` guard; `safeFilename` strips to `[a-zA-Z0-9_\- ]`; storage paths constructed server-side from generated ids (`attachmentRelativePath`), never from raw input; proxy rejects `%00`, control chars, and `SCANNER_PATTERN` (incl. `..`, `%2e%2e`, `%2f`) in pathname (`proxy.ts:119-128`); cert/attachment `pdfPath` read only after tenant-scoped `findFirst` |
| **Unsafe file paths** | Clean | Same controls; uploads renamed to generated ids on disk (`bank-import.ts:130` sanitises too); no user-supplied path ever reaches `fs.*` unvalidated |
| **SSRF** | Clean (post-§9) | Webhook create/update/dispatch all through `assertSafeWebhookUrl` + DNS-fail-closed resolve (`webhooks.ts:143,173,450` — AP-01/AP-06); remaining `fetch` targets are fixed/env: `api.resend.com` literal, Nominatim/Postcodes.io literals with `URLSearchParams`, Xero/QB/FA fixed bases + OAuth configs, `env.smsHttpUrl`, `provider.baseUrl` (env), `SITEVERIFY_URL`, Stripe APIs; no request-controlled hostname reaches any `fetch` (grep of dynamic-URL fetches all traced to env/config) |
| **Header injection** | Clean | Cert download strips `[\r\n\x00-\x1f]` **and** `"` from filename (`download/route.ts:28`); attachment/receipt filenames passed through `encodeURIComponent` (encodes CR/LF/`"`); calendar/SA/tax-pack/mileage/CIS/time/YTD filenames built from validated numbers or `toISOString().split("T")[0]` — calendar filename additionally gated by strict `parseISODate` *before* header construction (throws 400); dynamic-id filenames (`floor-plan-${id}`, `certificate-${id}`) only reached after the record exists (cuid charset) |
| **CRLF injection** | Clean (app-layer) + IV-05 (ICS content) | HTTP response headers: all interpolations either sanitised (cert), `encodeURIComponent`-ed, or charset-limited per above; email subjects: `stripHtml` does **not** strip CR/LF, but nodemailer `mime-node` replaces `\r?\n|\r` with space in header values (library source `mime-node/index.js:1224,1293,1313,1336-1345` — transport-layer control verified); Resend path sends JSON body (no raw headers). `x-request-id` only honoured when UUID-shaped (`proxy.ts:27-29`) |
| **Deserialisation** | Clean | No `eval`/`new Function`/`vm`/`node-serialize`/`unserialize`/`pickle` equivalents (grep negative in `src/`); JSON parsed only via `JSON.parse` behind `readJson` + Zod; no archive *extraction* of user files (tax-pack *creates* zips via `archiver`; no adm-zip/extract-zip/unzipper/yauzl consumers) |
| **Prototype pollution** | Clean | No deep-merge of user input (no `deepmerge`/`lodash.merge` in `src/`; `deepmerge-ts` pinned only for build dedupe); the two `Object.assign` sites (`CsvImportPage.tsx:80,151`) merge a fixed client-side `extraBody` config into a local request object — not attacker-shaped; Zod `.strip` removes unknown keys (incl. any `__proto__` own-property from `JSON.parse`) before any object spread |
| **Allow-list validation (server-side)** | Clean | Status: `VALID_STATUSES.includes(status)` (`credit-notes/route.ts:96`); sort: literal ternary chains never forwarded raw (`invoices.ts:432-434`, `quotations-dashboard.ts:63-65`); status transitions via `VALID_TRANSITIONS` maps (`quotations.ts:620`, `purchase-orders.ts:110`, `calendar.ts:25`); providers `isValidProvider` (`integrations.ts:50`); certificate types / vehicle types / depreciation methods / import statuses all `.includes`-checked; webhook events against configured allow-list (`webhooks.ts:393`); AI inputs Zod-validated end-to-end (`.max()` ubiquitous in `ai/schemas.ts`) |
| **Maximum-size constraints** | Clean with IV-04 caveat | JSON: `readJson` 2 MB streaming **including chunked** (`api-utils.ts:12,53-89`); proxy 413/414 + 2048-char path cap (`proxy.ts:111-133`); CSV imports: `DEFAULT_MAX_BYTES` 1 MB / 5 000 rows, bank 2 MB / 10 000 rows (`csv-parser.ts:36-39`) + route-level 5 MB `file.size`; multipart: per-route `file.size`/`buffer.length` caps (logo 2 MB, attachments 2 MB×10, receipts 10 MB, tax-quarter receipts 10 MB, cert upload 10 MB, cert create 20 MB, floor plan 20 MB) — enforced **after** parse (IV-04); AI schemas bounded (`.max()` on every field/array) |

## Safety-gate log (§0)

- Static analysis + local pure-function execution only (`csvEscape`/`intParam` temp script — no server, no DB, no secrets).
- Library source read: nodemailer `mime-node` header handling (local `node_modules`).
- Git usage read-only (`git log`, `git status`).
- No production HTTP requests; no config/env changes; no secret values printed.
- Attack-class probes against live endpoints (formula-open, chunked oversize upload, SMS send, uncapped pagination fetch, SSRF probes): **Not Executed — Production Safety Restriction**.
- Report-collection pass: no application code modified (static analysis + local pure-function tests only); no production requests, no config/secret changes, no secret values printed.
- Fix pass (2026-09-24, user-approved): application code modified for IV-01…IV-05 only; gates `lint → typecheck → test` green (1530/115). Same prohibitions observed: no production requests, no config/secret changes, no secret values printed.

## Open questions

1. **OQ-1:** Does Next.js 16's `req.formData()` impose its own internal body cap (undici/Request spec limits)? Not verified — determines how much of IV-04 is already mitigated by the framework vs. fully attacker-sized.
2. **OQ-2 (functional + security) — RESOLVED with the IV-04 fix:** Proxy rejected **all** `Content-Length > 2 MB` (`proxy.ts:133`, runs before the `/api` early-return) — i.e. legitimate 10–20 MB receipt/certificate/floor-plan uploads would 413 in prod for any client that sends Content-Length (browsers always do). Fixed by exempting `multipart/form-data` from the global 2MB cap; JSON and other bodies keep it, and each multipart route now enforces its own larger cap via `requireContentLength`. A post-deploy >2MB upload smoke test is still a sensible operator check.
3. **OQ-3:** Does Cloudflare (or Railway's edge) in front of prod strip/normalise `Transfer-Encoding` or cap chunked bodies? Would narrow IV-04's practical size.
4. **OQ-4:** `SmsRecord.body` — should the Prisma column be length-limited at the DB layer (migration) as defence in depth for IV-03?
5. **OQ-5:** Severity calibration for IV-01 — confirm target spreadsheet estate (desktop Excel version / Excel for web / LibreOffice) to refine whether DDE-class payloads are in scope or hyperlink-only.

## Operator actions

1. ~~Decide fixes~~ **Done** — IV-01…IV-05 approved and implemented 2026-09-24; gates green (lint · typecheck · 1530/115); committed + pushed `773d3d0` (gitleaks clean).
2. ~~Verify OQ-2 before approving IV-04~~ **Done** — resolved during the IV-04 fix (multipart exempted from the proxy 2MB cap); post-deploy >2MB upload smoke test recommended.
3. Optional follow-ups not applied: OQ-4 (`SmsRecord.body` DB length limit — migration), A-05 (email-side sibling of IV-03), OQ-1/OQ-3 (edge/framework capacity questions).
4. Carried, unchanged: A-03 (OAuth raw SQL/state), A-09/AP-03 (rate-limiter architecture bounds IV-03/IV-04), M-05 (RLS), §5 deferred batch.
