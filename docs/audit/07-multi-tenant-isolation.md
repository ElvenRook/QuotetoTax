# Section 7 — Multi-Tenant Isolation Audit (QuotetoTax)

> Per `docs/Master Security Audit.md` §7 (lines 349–386), findings format §30, false-positive control §31, severity §29. Method: static sweep of all **218** API route files plus the full DAO layer under `src/server/`, line-by-line spot verification of every candidate by this auditor, **three executed PoC runs** against a throwaway Postgres schema (`qtt_t_*`, dropped after each run), and re-runs of the two isolation regression suites (`isolation.test.ts` 16/16, `portal-api.test.ts` 30/30 — green). Execution safety gate §0 observed: **no production requests, no config/secret changes, no secret values printed, no application code modified**; all temp PoC artifacts deleted (tree verified clean). Collected 2026-09-24; baseline tree includes the §6 remediations (R-01…R-14, applied 2026-09-23, suite then 1426/103 green) with those changes still uncommitted in the working tree.

Covers §7's checklist: tenant derivation (`businessId` via `requireOrg`), horizontal cross-tenant reads/writes/creates, IDOR on IDs from body/query/params, relation-join (include) reads that surface foreign rows through a scoped parent, portal client↔business binding, share links, file storage, exports/PDFs, email workflows, cron, inbound webhooks, AI, SSE/broadcast, dashboards/aggregates, and DB-level backstops (RLS). Builds on threat-model **T1** (IDOR), **T8** (portal), §6's R-04/R-05/R-08 FK-join class ("will re-verify systematically" per §6 close), and §5 **A-03** (OAuth state).

**Tenant model summary:** 51 of 81 models carry `businessId` (also `organizationId`/`ownerId`/`clientId`/`userId` on their respective planes). No `activeBusinessId` in session — `requireOrg()` (`src/server/org.ts`) derives session → `activeOrganizationId` → `Member` membership check → business; the resulting `OrgContext.businessId` is trusted server-side and never accepted from request bodies as tenant. Portal uses a separate `qtt.portal-session` token bound to `clientId+businessId` in DB. **No RLS anywhere** (M-05) — isolation is 100% app-layer.

## Findings register

| ID | Severity | Finding | Affected area | Status | Exploitability | Impact |
|---|---|---|---|---|---|---|
| M-01 | Medium | Recurring-invoice update accepts unvalidated `clientId`; relation-join reads leak foreign client PII (name, companyName, **email**); generate-invoice amplifies to full client record (phone, address) | `src/server/recurring-invoices.ts:297-298`; joins `:86-90,386`; amplify `:561` + `invoices-helpers.ts:312-326` | **Confirmed (executed PoC)** | Authenticated tenant + victim client cuid (not enumerable) | Cross-tenant customer PII disclosure (UK GDPR personal data) |
| M-02 | Medium | Calendar `assignedToId`/`quotationId` accepted unvalidated: foreign user **name** returned via include join; cross-tenant **notification injection** into victim's feed (attacker-controlled body); status-change re-notifies. Invoice/quotation `assignedToId` connects are the same class but dormant (schemas strip) — latent **email** leak | `validators.ts:307-320`; `calendar.ts:188-189,196-207,234-235,269-289,75`; `notifications.ts:70-98,128-129`; latent `invoices.ts:561-563`+`invoices-helpers.ts:334`, `quotations.ts:208-210`+`quotations-types.ts:133` | **Confirmed (executed PoC)**; latent paths Confirmed (static + schema-strip assertion) | Authenticated tenant + victim user cuid | Cross-tenant user name/existence disclosure; in-app notification phishing across tenant boundary; dangling cross-tenant FK writes |
| M-03 | Low | Supplier-bill update accepts unvalidated `supplierId`/`poId`/`jobId` and create leaves `poId`/`jobId` unvalidated (create `supplierId` is correctly checked); read join leaks foreign **supplier name** (same class as §6 R-08, which was fixed in POs but not here) | `supplier-bills.ts:192-193,253,265-266`; join `:93`; create `supplierId` check `:161-166` | **Confirmed (executed PoC)** | Authenticated tenant + victim supplier/po/job cuid | Cross-tenant supplier-name disclosure; relational integrity corruption |
| M-04 | Low | Certificate create/update accept unvalidated `clientId`/`quotationId` — cross-tenant FK write; DTO currently echoes IDs only (no name join found) | `certificates.ts:371-372,412-413`; schemas `validators.ts:419-449` | Confirmed (static) | Authenticated tenant + victim client/quotation cuid | Write-side boundary violation; latent join-read if a name select is ever added |
| M-05 | Informational | No PostgreSQL RLS — tenant isolation depends entirely on app-layer `businessId` predicates; one unscoped query in a future DAO silently breaks the boundary | `prisma/schema.prisma` (zero RLS/policies) | Confirmed | n/a (architectural) | No depth behind the single app-layer control |
| M-06 | Informational | Unscoped internal helpers + userId-only notification feed — each currently guarded by a precondition, but they are the recurrence sites for the M-01…M-04 class | `job-costing.ts:308-309`, `floor-plans.ts:411-438`, `job-runner.ts:109`, `quotations.ts:557`, `time-tracking.ts:616`, `businesses.ts:192-224`, `notifications.ts:128-129`, dormant `assignedTo` connects | Confirmed (guarded) | Requires a prior unvalidated-FK write | Defense-in-depth gap; notification feed is userId-only by design, so write-side membership checks are mandatory (root of M-02) |
| M-07 | Informational | Stripe webhook `?businessId=` query param is vestigial — ignored by verifier; tenant comes from signed metadata (signature always enforced) | `api/stripe/webhook/route.ts:20-38`; `stripe/webhooks.ts:36` | Confirmed | n/a (no bypass) | False-assurance hazard for future readers; remove the param |
| A-03 (§5) | *(carried)* | OAuth state: SQLite-dialect SQL fails on Postgres (42601) **and** `_state` never compared — latent login-CSRF if naively "fixed"; currently fail-closed | `src/server/oauth.ts:197-204,229-253` | Re-verified **(executed runtime probe)** | Currently fail-closed (feature dead) | Broken feature + non-functional CSRF control — no new ID, filed as A-03 |

---

### [Medium] Recurring-invoice `clientId` update enables cross-tenant client-PII read via relation joins

Status: Confirmed (executed PoC)

Risk:
`updateRecurringInvoice` validates ownership of the recurring row itself but then writes `patch.clientId` straight to the DB with **no tenant check** (`src/server/recurring-invoices.ts:297-298`), while the create path in the same file correctly validates it (`:214-217` — `findFirst({ id, businessId, deletedAt: null }) → 404`). Every subsequent read of that recurring invoice runs `RECURRING_INCLUDE`, which relation-joins `client { id, name, companyName, email }` (`:86-90`) and surfaces it through the serializer (`:386`). The scoped parent (`businessId: attacker`) is legitimate — Prisma happily follows the foreign FK. Amplification: `generateInvoiceFromRecurring` copies `recurring.clientId` into the new invoice (`:561`), whose reads use `INVOICE_INCLUDE` joining the full client contact block — phone and postal address included (`src/server/invoices-helpers.ts:312-326`).

Affected Area:
- `src/server/recurring-invoices.ts:297-298` — unvalidated write (root cause)
- `src/server/recurring-invoices.ts:214-217` — create-path validation that update lacks (the fix template)
- `src/server/recurring-invoices.ts:86-90,386` — client PII join + serialize (read primitive)
- `src/server/recurring-invoices.ts:561` + `src/server/invoices-helpers.ts:312-326` — invoice amplification (phone/address)
- Route: `src/app/api/recurring-invoices/[id]/route.ts` (PATCH → `updateRecurringInvoice`)

Evidence:
- Executed PoC run 1 (throwaway schema, since dropped): attacker tenant A updates its own recurring invoice's `clientId` to tenant B's client cuid → subsequent read returns `"Client B"` / `client-b@isolation.test` inside the scoped DTO. All 5 PoC assertions passed, including the create-path contrast (create with foreign `clientId` → 404, update → 200).
- Line reads quoted above; `INVOICE_INCLUDE` phone/address select confirmed at `invoices-helpers.ts:319-324`.
- Existing suite: `tests/integration/isolation.test.ts` covers quotation/invoice `clientId` patch rejection (16/16 green this session) but **has no recurring-invoice case** — this is a coverage hole, not a disproven claim (§31).

Attack Scenario:
An authenticated attacker who has obtained one victim client cuid (e.g. from a shared document, URL, or a colluding ex-employee — cuids are not enumerable, which caps severity at Medium not High) PATCHes their own recurring invoice `{ "clientId": "<victimClient>" }`. Each subsequent GET returns the victim's customer name, company name and **email**. Running the generator once produces a normal-looking invoice in the attacker's own tenant that carries the victim client's full postal address and phone number on every read, export and PDF path that uses `INVOICE_INCLUDE`.

Impact:
Cross-tenant disclosure of UK GDPR personal data (client name, company, email, phone, address) — a reportable data breach if exploited. Severity Medium (not High) purely because the victim cuid is unguessable; it becomes High wherever client UUIDs are exposed through any other channel.

Reproduction / Test:
Executed this session (PoC run 1, 5/5 green, schema dropped; temp file deleted). Repeatable form: seed two tenants, `updateRecurringInvoice(ownerA, recA, { clientId: clientB })` → expect success today, should be 404. No production calls (§0).

Root Cause:
Update path forgot the FK-validation branch its own create path already has — classic create-validates/update-forgets asymmetry (the exact class §6 filed as R-08 and fixed in purchase orders).

Recommended Fix:
1. In `updateRecurringInvoice`: when `patch.clientId !== undefined && patch.clientId !== null`, `await db.client.findFirst({ where: { id: patch.clientId, businessId, deletedAt: null } })` → 404 if missing (mirror `:214-217`).
2. Prefer a shared `assertClientInBusiness(clientId, businessId)` helper so the four validated sites (quotation, invoice, recurring, and future) cannot drift.

Regression Test:
`tests/integration/isolation.test.ts`: update recurring A with `clientId: clientB` → 404; with `clientId: clientA` → 200; read-back DTO's client email is always tenant A's.

Verification:
After fix, the PoC PATCH returns 404 and the suite stays green; add the negative case permanently.

---

### [Medium] Calendar `assignedToId`/`quotationId` unvalidated — cross-tenant user-name read + notification injection

Status: Confirmed (executed PoC)

Risk:
`calendarEventSchema` accepts `assignedToId` and `quotationId` as bare optional strings (`src/lib/validators.ts:316-317`; update schema is `.partial()` of the same, `:320`). `createCalendarEvent` and `updateCalendarEvent` write them verbatim with **no membership or tenant check** (`src/server/calendar.ts:188-189,234-235`). Two live consequences:
1. **Read primitive** — `listCalendarItems` include-joins `assignedTo { id, name }` (`:75`) and serializes it (`:107`): pointing `assignedToId` at any User cuid makes their **name** (and existence) return inside the attacker's own scoped calendar response.
2. **Write primitive** — the create path fires `createNotification({ userId: data.assignedToId, … title, body: "\"<attacker event title>\"" })` (`:196-207`), and `updateEventStatus → COMPLETED` re-notifies `existing.assignedToId` (`:269-289`). `createNotification` writes a `Notification` row for whatever userId it is given (`notifications.ts:82-94`), and `listNotifications` filters by **`userId` only — no businessId/organizationId** (`:128-129`). The victim therefore receives the attacker's notification — attacker-controlled body text — in their authenticated bell feed.

A third write, `quotationId` → foreign quotation cuid, is stored as a dangling cross-tenant FK; no event→quotation join exists (events include only `assignedTo`; quotation-side calendar items come from a separate `businessId`-scoped query at `:78-91`), so impact today is integrity-only.

**Dormant siblings (same class, one field away from activation):** `updateQuotation` (`quotations.ts:208-210`) and `updateInvoice` (`invoices.ts:561-563`) both `connect` an unvalidated `assignedToId`, and their include/serialize chains expose `assignedTo { id, name, email }` (`quotations-types.ts:133,214`; `invoices-helpers.ts:334,394`) — an **email** leak if ever reachable. They are currently unreachable from HTTP because neither `quotationPatchSchema` (`validators.ts:250-287`) nor `invoicePatchSchema` (`:356-369`) contains `assignedToId` — Zod strips it. PoC test 2 asserted exactly that strip for both schemas.

Affected Area:
- `src/lib/validators.ts:307-320` — schema accepts both fields as bare strings
- `src/server/calendar.ts:188-189,234-235` — unvalidated writes (root cause)
- `src/server/calendar.ts:75,106-107` — name join + serialize (read primitive)
- `src/server/calendar.ts:196-207` (create notify), `:269-289` (status-completed re-notify)
- `src/server/notifications.ts:70-98,128-129` — userId-only create/read (write primitive / feed)
- Latent: `src/server/quotations.ts:208-210,281-291`; `src/server/invoices.ts:561-563,614-625`; email joins `quotations-types.ts:133`, `invoices-helpers.ts:334`

Evidence:
- Executed PoC run 2 (throwaway schema, dropped; temp file deleted), 2/2 green:
  - `createCalendarEvent(ownerA, businessA, { assignedToId: ownerB, quotationId: quoteB, … })` → succeeds; both foreign IDs persisted.
  - `listCalendarItems(ownerA, businessA, …)` → the event's `assignedTo.name === "Owner B"` (**cross-tenant name read executed**).
  - `listNotifications(ownerB)` → row with title `"Calendar event assigned to you"` and body containing the attacker's event title (**cross-tenant injection executed**); after `updateEventStatus(…, "COMPLETED")`, a second row for the same victim (**re-notify executed**).
  - `invoicePatchSchema.safeParse({ assignedToId, … })` and `quotationPatchSchema.safeParse({ assignedToId, … })` → key stripped (dormancy assertion).
- First attempt failed only on a fire-and-forget race (create notification is not awaited) — a 700 ms settle confirmed the row; the non-await is itself noted as an reliability aside, not a security control.
- `notifications.ts:35` — preferences are opt-out ("missing key = enabled"), so default users receive injected notifications.

Attack Scenario:
Attacker creates a calendar event titled `"Urgent: confirm payment details to account 12345678"` assigned to a victim userId. The victim's in-app bell shows "Calendar event assigned to you" with that body, sourced from an organization id the victim does not belong to, with the attacker's user as actor. The attacker's calendar API response also confirms the victim user's name. Repeat at 60 req/min (route rate limit) for feed flooding; no victim interaction with the attacker's tenant is ever required.

Impact:
Cross-tenant user name/existence disclosure plus authenticated-context notification phishing (in-app spear-phishing primitive) and cross-tenant notification-feed flooding. Integrity: arbitrary-user FK rows on calendar events. Severity Medium — requires a victim user cuid (non-enumerable), but the write crosses the tenant boundary with attacker-controlled content.

Reproduction / Test:
Executed this session (PoC run 2, 2/2). Repeatable form: as tenant A, `POST /api/calendar { assignedToId: "<userB>", quotationId: "<quoteB>" }` → 201 today (should be 422/404); then `GET /api/calendar` shows `assignedTo.name` of B; user B's `GET /api/notifications` contains A's body text. No production calls (§0).

Root Cause:
Two independent gaps: (a) the DAO never re-checks that `assignedToId` is a member of the caller's organization (schema shape ≠ tenant policy), and (b) the notification feed intentionally scopes by `userId` only (a user may span businesses), which makes **write-side membership validation mandatory** — but `createNotification` trusts every caller's `userId`.

Recommended Fix:
1. In `createCalendarEvent`/`updateCalendarEvent`: validate `assignedToId` against `db.member.findFirst({ where: { userId, organizationId } })` (org of caller's business) → 422; validate `quotationId` with `findUnique({ id, businessId })` → 404. Prefer validating in the DAO, not only the schema.
2. Defense in depth in `notifyAssignedUser`/`createNotification`: optional `expectedOrganizationId` assert before insert.
3. Apply the same membership assert in `updateQuotation`/`updateInvoice` assignedTo connects **now**, while dormant — a future schema addition should not silently activate an email leak.

Regression Test:
`tests/integration/isolation.test.ts`: calendar create with foreign `assignedToId` → 422; with own-org member → 201; `listNotifications(foreignUser)` contains no row from caller's businessId; `listCalendarItems` never returns a name belonging to a non-member. Unit: schema-strip assertions for quotation/invoice patch schemas (guards dormancy).

Verification:
After fix, PoC run-2 assertions invert (422/empty feed); isolation suite green.

---

### [Low] Supplier-bill `supplierId`/`poId`/`jobId` unvalidated — foreign supplier-name leak via join

Status: Confirmed (executed PoC)

Risk:
`updateSupplierBill` accepts **all three** FKs from input with no tenant validation: `supplierId` (`supplier-bills.ts:253`), `poId` (`:265`), `jobId` (`:266`). Reads then relation-join the supplier and the serializer returns `supplierName: row.supplier?.name` (`:93`) — pointing `supplierId` at another tenant's supplier leaks that supplier's **name** through the attacker's own scoped bill. The create path is half-fixed already: it correctly validates `supplierId` (`:161-166` — `findFirst({ id, businessId }) → 404`) but writes `poId`/`jobId` unvalidated (`:192-193`). This is the same class §6 filed as R-08 against purchase orders and already fixed there (`purchase-orders.ts:329-350,418-446` validates supplier, po, job, quotation on both paths) — the sibling module was never finished.

Affected Area:
- `src/server/supplier-bills.ts:253,265-266` — unvalidated update writes (root cause)
- `src/server/supplier-bills.ts:192-193` — create-path `poId`/`jobId` also unvalidated; `:161-166` — create `supplierId` validated (contrast within the same function)
- `src/server/supplier-bills.ts:93` — `supplierName` join leak (read primitive)
- Contrast/fix template: `src/server/purchase-orders.ts:329-350,418-446` (R-08 remediation)

Evidence:
- Executed PoC run 1: update bill A with `supplierId: supplierB` → read-back DTO contains `"Supplier B"` name; update with `jobId: jobB` / `poId: poB` → both foreign FKs persisted (5/5 run green, schema dropped).
- Full file read of `supplier-bills.ts` and `purchase-orders.ts`; serializer join confirmed.

Attack Scenario:
Attacker who knows a victim supplier cuid PATCHes their own bill `{ "supplierId": "<victimSupplier>" }` → every subsequent bill read, list and export displays the victim's supplier name. `jobId`/`poId` writes leave dangling cross-tenant references (no bill→job/PO read join found — integrity impact).

Impact:
Cross-tenant supplier business-name disclosure (lower sensitivity than client PII — hence Low) plus relational integrity corruption that later unscoped joins (M-06 class) could amplify.

Reproduction / Test:
Executed PoC run 1 (assertions above). No production calls (§0).

Root Cause:
Copy-paste asymmetry: POs were hardened for R-08; supplier bills were not — the validation helper was never shared.

Recommended Fix:
Mirror `purchase-orders.ts`: on **update**, validate `supplierId`/`poId`/`jobId` via `findFirst({ id, businessId }) → 404` (null clears allowed where the field is nullable); on **create**, add the same check for `poId`/`jobId` (supplierId is already correct at `:161-166`). Extract the PO's validation block into a shared helper used by both modules.

Regression Test:
`tests/integration/supplier-bills.test.ts` (or isolation suite): foreign supplier/po/job ids → 404 on create and update; own ids → 200; DTO `supplierName` never foreign.

Verification:
PoC run-1 assertions invert; suite green.

---

### [Low] Certificate `clientId`/`quotationId` unvalidated — cross-tenant FK write

Status: Confirmed (static)

Risk:
`createCertificate` (`certificates.ts:371-372`) and `updateCertificate` (`:412-413`) accept `clientId`/`quotationId` from input and write them without tenant validation; both are bare strings in `certificateCreateSchema`/`certificateUpdateSchema` (`validators.ts:419-449`). Unlike M-01/M-03, the certificate DTO was read end-to-end: it **echoes the FK ids only** — no relation-join of client name/email was found (`certificates.ts` serializer + includes). So today the impact is write-side integrity (attacker's certificate row references a foreign client/quotation), plus a latent join-read if anyone later adds `client: { select: { name } }` — the exact mistake already proven live in M-01/M-03.

Affected Area:
- `src/server/certificates.ts:371-372` (create), `:412-413` (update)
- `src/lib/validators.ts:419-449` — schemas accept bare strings
- List filter `clientId` (`certificates.ts`) — filters attacker-owned rows by foreign id (returns nothing foreign; verified no leak direction)

Evidence:
Full reads of create/update/serialize paths; grep of `certificates.ts` shows no `include`/`select` of client or quotation fields beyond ids. **Not PoC-executed** (static per §31; downgrade if a join is later added without a check).

Attack Scenario:
Attacker creates a certificate with `clientId: <victimClient>` → their certificate now claims association with the victim's customer; any future feature that exports certificates grouped by client, or joins client details, crosses the boundary without further bugs.

Impact:
Write-side tenant-boundary violation; integrity/GDPR-hygiene (attacker's data references a foreign data subject id). No current read leak → Low.

Reproduction / Test:
Static trace (lines above). Safe local proof: `createCertificate(ownerA, businessA, { …, clientId: clientB })` → succeeds today, should 404.

Root Cause:
Same create/update-forget asymorphism; no shared FK-validation helper.

Recommended Fix:
Validate both FKs `{ id, businessId } → 404` on create and update (and `deletedAt: null` for client, matching quotation/invoice).

Regression Test:
Isolation suite: certificate create/update with foreign clientId/quotationId → 404; own → 201/200.

Verification:
PoC case added to suite; green after fix.

---

### [Informational] No database RLS — single-layer (app-only) isolation

Status: Confirmed

Risk:
`prisma/schema.prisma` contains no `RLS`/policy declarations (grep: zero) and no migrations create policies. Every one of the ~51 `businessId` tables relies solely on application code remembering the predicate. The §6/§7 findings are precisely the places where that memory failed (R-04/R-05/R-08 fixed; M-01…M-04 open).

Affected Area: entire persistence layer.

Evidence: schema + migration grep; Neon/Postgres connection is a normal app role with full table access.

Attack Scenario:
Not directly exploitable — but any future raw query, `findUnique` on id-only, admin script, or compromised app credential sees **all tenants' rows**.

Impact:
No depth behind the single control; a single bug = full multi-tenant breach; also complicates the §7 "DB-level backstops" checklist item (answer: none exist).

Reproduction / Test:
n/a (architectural observation).

Root Cause:
App-layer-only isolation was the original design; RLS was never scoped.

Recommended Fix:
Phase it: per-transaction `set_config('app.businessId', …)` + `FORCE ROW LEVEL SECURITY` policies on the highest-value tables (Client, Invoice, BankAccount, ApiKey, OAuthConnection) with a dedicated migration; keep app predicates as the primary layer (defense in depth, not replacement). Alternatively document app-only isolation as an accepted risk in `SECURITY.md` with the shared-helper + suite strategy below.

Regression Test:
Post-RLS: a DB-level test connecting as the app role and querying another tenant's Client without `set_config` returns zero rows.

Verification:
`npm run db:check-drift` stays clean; isolation suite still green (RLS should be invisible to correct app code).

---

### [Informational] Unscoped internal helpers and userId-only notification feed — guarded today, recurrence sites tomorrow

Status: Confirmed (each guarded — no live exploit found)

Risk:
Internal DAO helpers take ids without `businessId`, relying on caller preconditions. Each was individually traced and is currently safe; they are listed because they are where the next M-01-class bug will appear, and because two of them (notification feed, dormant `assignedTo` connects) are one schema edit away from live.

Affected Area (helper → guard):
- `job-costing.ts:308-309` — `invoiceLineItem.findFirst({ where: { jobCostEntryId } })` **no businessId** → guard: entry pre-scoped at `:298-300` (`job: { businessId }`), and `jobCostEntryId` is **not HTTP-writable** (`invoiceLineItemSchema`, `validators.ts:328-340`, omits the field — Zod strips; linkage written only by internal scoped code at `job-costing.ts:248,635`). Residual risk if either premise changes.
- `floor-plans.ts:411-438` — `updateFloorPlanStatus`/`saveDetectedRooms` id-only → guard: detect route resolves quotation `{ id, businessId }` first (`api/quotations/[id]/floor-plan/detect/route.ts` precondition).
- `import/job-runner.ts:109` — `getImportJob(jobId)` id-only → guard: `api/import/status/[jobId]/route.ts` performs an explicit businessId check before render.
- `quotations.ts:557` — `assertQuoteAiReviewed` → guard: called after scoped quote fetch (`:581`).
- `time-tracking.ts:616` — `jobCosting.findUnique` inside sync → guard: caller validated the time entry's job under businessId (R-04 remediation, §6).
- `businesses.ts:192-224` — logo/owner helpers drop the `ownerId` predicate when `businessId` is passed → guard: callers use `requireOrg`-derived businessId (trusted), never request input.
- `notifications.ts:128-129` — feed filtered by `userId` **only** → by design (a user may belong to several businesses) ⇒ **write-side** membership validation in every `createNotification`/`notifyAssignedUser` caller is mandatory; today calendar violates it (M-02), team-invite (`api/team/invite/route.ts:59-66`, self-notify) and auth hook (`auth.ts:268-275`, membership just granted) are safe.
- Latent connects: `invoices.ts:561-563`, `quotations.ts:208-210` — dormant (see M-02).

Evidence:
Every guard line quoted/read this session; jobCostEntryId HTTP-unwritability confirmed via `invoiceLineItemSchema` read (`validators.ts:328-340`) and producers grep (only `job-costing.ts:248,635` internal writes).

Impact:
No current exploit; architectural recurrence risk. The M-02 root cause (userId-only feed + trusting callers) is live.

Reproduction / Test:
n/a (verified-clean with citations).

Recommended Fix:
Convention + lint: a `tenantScoped` ESLint rule or unit test (pattern exists: §6's `authz-remediation.test.ts` guard-coverage scan) that flags `findUnique`/`findFirst`/`update`/`delete` on models with a `businessId` column when the `where` clause lacks `businessId` — allowlisting the helpers above with their guard comments.

Regression Test:
Extend `tests/unit/authz-remediation.test.ts`-style scan for id-only queries on tenant models.

Verification:
Scan runs in CI; new unscoped query fails the build.

---

### [Informational] Stripe webhook `?businessId=` parameter is vestigial

Status: Confirmed

Risk:
`api/stripe/webhook/route.ts` reads a `businessId` query parameter and forwards it, but `verifyStripeWebhook(_businessId, …)` (`stripe/webhooks.ts:36`) **ignores** it: tenant resolution comes from the signed event's metadata, and the signature check is unconditional (`route.ts:20-38` rejects on missing/invalid `stripe-signature` before anything else). No isolation bypass exists — the finding is that the parameter invites a future reader to believe tenant scoping is query-driven.

Evidence: full reads of both files this session; signature gate precedes all tenant logic.

Impact:
None today (fail-closed by signature). Documentation/review hazard only.

Reproduction / Test:
Static.

Recommended Fix:
Delete the query param from the route and the `_businessId` argument, or rename to `_deprecatedBusinessId` with a comment that metadata+signature are the only tenant source.

Regression Test:
Existing stripe webhook tests continue green; add assert that no tenant logic reads `req.nextUrl.searchParams`.

Verification:
Unit test on the webhook route with wrong `?businessId=` but valid signature → still processes the signed tenant (proves param irrelevance).

---

## Verified-clean inventory (§7 checklist coverage)

| Check | Result | Evidence |
|---|---|---|
| Tenant derivation | ✅ `requireOrg()` = session → activeOrganizationId → fresh `Member` check → business (`src/server/org.ts`); `businessId` never taken from request bodies as tenant; `OrgContext` trusted server-side | full read; §6 established same |
| Route sweep (218 files) | ✅ House pattern `findFirst({ id, businessId }) → 404` holds; bodies/queries never set `businessId` on writes (writes take it from `requireOrg`) | complete sweep (explore agent) + line-by-line verification of every exception filed as M-01…M-04 |
| Relation-join (include) reads | ✅ Exceptions filed: M-01 (recurring→client), M-02 (calendar→assignedTo name; latent quote/invoice→assignedTo email), M-03 (bill→supplier). All other high-value includes (invoice→client, quote→client, PO→supplier) sit behind validated FKs or scoped parents with validated FKs post-R-08 | include-by-include spot checks; three executed PoCs |
| Creates | ✅ `businessId` always from session/org context; child FKs (clientId, jobId, supplierId…) validated on quotation/invoice/PO create; exceptions: recurring create ✓ validates clientId, supplier-bill create (poId/jobId), certificate create (M-03/M-04) | create-path reads |
| List/aggregate/dashboard queries | ✅ all carry `businessId` (and team-scope spreads) in `where` — expenses, receipts, jobs, tax quarters, assets, api-keys, webhooks, notifications-by-user*, audit (R-03 fixed: `OR: [{ businessId }, { businessId: null, userId: caller }]`), dashboards | grep sweep + §6 inventory carry-over |
| Portal (T8) | ✅ every portal query filters `clientId` **and** `businessId` from `PortalContext`; context from DB-validated session token, never client input; portal-disabled/deleted kills session | `portal-queries.ts`, `client-auth.ts`; **portal-api.test.ts 30/30 green this session** |
| Share links | ✅ 192-bit token = capability; lookups by token then scoped to owning business; AI-review gate intact | `shares.ts` full read (explore + spot verify) |
| File storage | ✅ paths `{businessId}/{quoteId}/{uuid}.ext`; `assertSafePath` blocks traversal; downloads re-check tenant | `storage.ts` full read |
| Exports / PDFs | ✅ CSV exports and invoice/quote/PO PDFs query through scoped DAOs first (404 before render); R-07 fix repaired PO PDF permission call | route reads; §6 R-07 remediation note |
| Email workflows | ✅ pre-send tenant check on recipient/template resolution; isolation suite case "email send scoped" green (16/16) | `isolation.test.ts` L137-140; `email-senders.ts` spot checks |
| Cron | ✅ `CRON_SECRET` + timing-safe compare; sweep operates per-business internally | `api/cron/sweep` read |
| Inbound webhooks | ✅ Stripe: signature mandatory, tenant from signed metadata (M-07 removes the vestigial param); email-status webhook: `WEBHOOK_SECRET` + secretsEqual; tenant from signed payload rows | route reads |
| AI | ✅ every action Zod-validated, `AiGeneration` row carries caller `businessId`; no cross-tenant response cache; privacy mode → offline path; AI output never auto-published (review gate) | `ai/service.ts` + explore |
| SSE / broadcast | ✅ connections keyed by `businessId` (`broadcast.ts:48-56`); post-§6 R-10 the stream revalidates session/2FA/ownership per heartbeat | full reads; §6 remediation |
| Session-only routes (`requireApiUser`) | ✅ all self/`ownerId`-scoped (5 methods) — carry-over from §6 inventory, re-confirmed | §6 report + spot check |
| Public routes | ✅ each has a non-session gate (health, auth, portal magic+Turnstile, share tokens, Stripe signature, webhook secret, cron secret) | §6 inventory carry-over |
| DB-level backstops | ❌ **none** — M-05 (no RLS) | schema grep |
| Unscoped internal helpers | ⚠️ 8 sites, all currently guarded — M-06 | per-site line citations above |
| Test coverage | ✅ executed this session: `isolation.test.ts` **16/16**, `portal-api.test.ts` **30/30**, PoC run 1 **5/5**, PoC run 2 **2/2**; ❌ gaps: recurring clientId, calendar assignedToId, supplier-bill FKs, certificate FKs, notification cross-tenant cases | test outputs this session |

\* Notification feed is userId-only **by design** (M-06) — safe only if every writer validates membership (M-02 shows one does not).

**Coverage gaps for §26/§28 test backlog:** M-01…M-04 negative cases (listed per finding), schema-strip dormancy assertions for quotation/invoice `assignedToId`, notification-membership cases, unscoped-helper scan (M-06), stripe param-irrelevance test (M-07).

Threat-model cross-check: **T1** — house convention + suites hold the line; residual live exceptions are exactly M-01…M-04 (FK-join class; R-04/R-05/R-08 from §6 verified fixed in-tree: time-tracking FK validation, teams org filter, purchase-orders create+update validation). **T8** — closed clean (30/30). **T5** — out of scope here (§5); R-10 heartbeat revalidation verified as predecessor. A-03 (§5) re-verified with a runtime probe: OAuth state storage SQL fails 42601 on Postgres (fail-closed) **and** the state value is never compared — latent login-CSRF, no new ID.

## Safety-gate compliance log (§0)

- Local throughout. All dynamic tests ran against **throwaway schemas** (`qtt_t_s7poc` / prior `qtt_t_*`), each dropped in teardown; **zero requests to production**, no sign-ins outside test fixtures, no payload ever aimed at a deployed instance.
- No config or secret changes; no secret values printed (emails in quotes are fixtures like `client-b@isolation.test`).
- No application code modified — this report is the only durable artifact; **both temp PoC test files were deleted** and `git status` verified free of them (one pre-existing modified-file set from §6 remediation remains untouched).
- Live exploitation against real tenants: **Not Executed — Production Safety Restriction**; every confirmed finding above has an executed local equivalent or an explicit static-only label (M-04, M-05…M-07).
- False-positive control §31: every "Confirmed (executed)" claim maps to assertions that passed in a run cited above; the one failed first attempt (notification race) was diagnosed, corrected with a settle delay, and re-run green — no claim rests on the failed run. Dormancy claims are backed by schema-parse assertions, not inference.

## Immediate actions for the operator

1. **M-01 first** — one-branch fix (mirror create path) + isolation-suite case; highest-sensitivity data (client email/address) at stake.
2. **M-02** — validate `assignedToId` membership + `quotationId` tenancy in the calendar DAO; add the `createNotification` membership assert; pre-emptively guard the dormant quotation/invoice connects (cheap now, expensive if activated).
3. **M-03/M-04** — fold into the next change with the shared FK-validation helper (supplier bills + certificates + recurring), each with a suite case; POs show the finished pattern.
4. **M-06** — stand up the unscoped-query scan (extend `authz-remediation.test.ts`) so the class cannot recur silently.
5. **M-07** — delete the vestigial webhook param in a cleanup commit.
6. **M-05** — product/security call: RLS phase-in vs documented accepted risk (open question below).
7. Carried: §4 S-02 password rotation OPEN; §5 A-01…A-14 fixes deferred by operator; §6 open product questions (admin matrix, invitation email visibility).

## Open questions carried forward

- **RLS or documented app-only isolation?** (M-05) — needs an operator decision before any schema-policy work.
- Should notification preferences/`listNotifications` gain an org/business scoping dimension anyway (UX + blast-radius), or stay user-global with write-side validation only?
- Product intent: is cross-user assignment (calendar dispatch board) supposed to be org-wide or business-wide? The team-scope comment (`team-scope.ts:10`) implies TeamMember-mediated visibility — assignment validation should follow whatever scope product confirms.
- Dormant invoice/quotation assignment feature: ship it with the M-02 guard, or delete the dead `assignedToId` branches?
- *(from §5, still open)* Turnstile keys on Railway?; trusted-proxy CIDR; access-log query-string retention.
- *(from §6, still open)* admin business/settings matrix normalization; invitation emails visible to members?
- *(from §4, still open)* CI `secrets.DATABASE_URL` target; `SENTRY_DSN`; Railway env inventory; S-02 rotation.

---

## Remediation status (2026-09-24, after report)

User approved §7 M-01…M-04 fixes. Applied + gated (lint ✓, typecheck ✓, **1456 tests / 106 files** green — baseline was 1426/103):

| ID | Status | Change |
|---|---|---|
| M-01 | **Fixed** | `updateRecurringInvoice` now validates `patch.clientId` via `findFirst({ id, businessId, deletedAt: null }) → 404` inside the tx (mirrors the create path); null-clear skips the lookup |
| M-02 | **Fixed** | `createCalendarEvent`/`updateCalendarEvent` validate `assignedToId` (org `Member` lookup → 404) and `quotationId` (`{ id, businessId }` → 404); `updateEventStatus` completion notify now filters target ids through `member.findMany` (stale foreign rows can no longer be notified); `notifyAssignedUser` asserts org membership before writing; dormant `assignedTo` connects in `updateQuote`/`updateInvoice` validated the same way (schemas still strip the field — dormancy assertion added) |
| M-03 | **Fixed** | `updateSupplierBill` validates `supplierId`/`poId`/`jobId` (`{ id, businessId } → 404`, null clears allowed); `createSupplierBill` gained the missing `poId`/`jobId` checks (`supplierId` was already correct) — mirrors the R-08 purchase-order pattern |
| M-04 | **Fixed** | `createCertificate`/`updateCertificate` validate `clientId` (`deletedAt: null`) and `quotationId` (`{ id, businessId }`) → 404; null clears skip lookups |
| M-05 | Open | RLS vs documented app-only isolation = operator decision (open question above) |
| M-06 | Open | Unscoped-helper scan (extend `authz-remediation.test.ts`) = follow-up hardening |
| M-07 | Open | Vestigial Stripe `?businessId=` param removal = cleanup commit |

Regression tests: `tests/unit/recurring-invoices.test.ts` (M-01 describe: foreign → 404, own → ok, null-clear), `tests/unit/calendar-tenant.test.ts` (M-02: create/update FK rejections, member positive + notification, stale-assignee status-notify filter, `notifyAssignedUser` guard), `tests/unit/validators.test.ts` (M-02 dormancy: `assignedToId` stripped from quotation/invoice patch schemas), `tests/unit/supplier-bills.test.ts` (M-03: all three FKs × create/update + null-clear), `tests/unit/certificates.test.ts` (M-04: FK rejections × create/update + own + null-clear).

---

*Section 7 complete (report + M-01…M-04 fixes; M-05/M-06/M-07 open as documented). Next: §8 per `docs/Master Security Audit.md` — await operator "go".*
