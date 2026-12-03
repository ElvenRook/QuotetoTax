# Section 6 — Authorisation and Access-Control Audit (QuotetoTax)

> Per `docs/Master Security Audit.md` §6 (lines 314–348), findings format §30, false-positive control §31, severity §29. Method: local, read-only source inspection of the application **and the installed better-auth 1.7.2 organization-plugin source** (`node_modules/better-auth/dist/plugins/organization/…`), a complete sweep of all **218** API route files, plus spot verification of every candidate by this auditor (no claim below rests on inference alone). Execution safety gate §0 observed: **no production requests, no config/secret changes, no secret values printed, no code modified.** Collected 2026-09-23 at `main` (`92965d0`).

Treats authentication (§5) and authorisation as separate controls. Covers §6's checklist: IDOR/BOLA, vertical/horizontal privilege escalation, missing route guards, missing server-side permission checks, client-only restrictions, insecure direct queries, admin/hidden routes, role handling, stale permissions, deleted-user access, org/member bypass, invitation abuse, cross-account access — and the five-point per-endpoint verification (authenticated? authorised? ownership verified server-side? query constrained? identifier swap safe?). Builds on threat-model **T1** (IDOR), **T7** (RBAC escalation), **T8** (portal IDOR), **T9** (SSE authz gap), TB-3/TB-3b.

## Findings register

| ID | Severity | Finding | Affected area | Status | Exploitability | Impact |
|---|---|---|---|---|---|---|
| R-01 | High | Arbitrary custom-permission grant: no allowlist, self-target allowed → admin reaches owner-equivalent `authorizeOrg` surface | `api/team-members/[id]/permissions/route.ts:49-83` | Confirmed (static) | Authenticated admin (or anyone holding `team:update`); self-grant, no UI needed | Vertical escalation: bank details, API keys, webhooks, SMS/integration secrets, time-tracking — owner-equivalent |
| R-02 | High | Member eviction broken for **every** role (incl. owner); no user-deletion endpoint exists | better-auth `crud-members.mjs:202-207` vs app roles `auth.ts:40-129` | Confirmed (library + config trace) | n/a (control failure) | Rogue/compromised member can only be removed via direct DB edit; §6 "deleted-user access" control inoperable |
| R-03 | Medium | Audit trail exposes **cross-tenant** auth activity + source IPs via `businessId: null` rows | `api/audit/route.ts:76-78,99-118`; `auth/[...all]/route.ts:40-88` | Confirmed (static) | Any tenant owner/admin (`audit:read`) | Foreign tenants' sign-in success/failure/blocked events, timestamps, IPs (emails **not** exposed — auth rows carry `userId: null`; disproven) |
| R-04 | Medium | Cross-tenant calendar-event write: `calendarEventId` used unvalidated in `findUnique`/`update` | `src/server/time-tracking.ts:156-157,172-196` | Confirmed (static) | Session of any tenant; needs victim event id (cuid) + event in EN_ROUTE/ON_SITE status | Overwrite another tenant's job-event timestamps and GPS coordinates |
| R-05 | Medium | Cross-org team-member PII read: `getTeamMembers(teamId)` never checks `team.organizationId` | `src/server/teams.ts:141-149`; `api/team/[teamId]/members/route.ts:13` | Confirmed (static) | Session + knowledge of a foreign `teamId` (cuid) | Names, **email addresses**, avatar URLs of arbitrary orgs' members |
| R-06 | Medium | Irreversible GDPR erasure gated by `client:read` — **any member** can trigger it (export too) | `api/privacy/erasure/route.ts:20`; `api/privacy/export/route.ts:18` | Confirmed (static) | Authenticated member | Destructive PII redaction of any client by lowest-privilege role; full dossier export likewise |
| R-07 | Medium | Permission layer bypassed on 24 methods: `requireOrg` but no `authorizeOrg` — membership-only mutations/reads (table below) | tax-quarter expenses, import providers, integrations GET, sweep, routes, interest, PDFs | Confirmed (static, all 218 files swept) | Authenticated member (lowest role) | Vertical escalation inside the org (e.g. member deletes tax expenses, disconnects accounting OAuth, reads integration state); **no cross-tenant escape** (all tenant-scoped) |
| R-08 | Medium | Purchase-order update writes `jobId`/`quotationId` verbatim — foreign-tenant FK attach | `src/server/purchase-orders.ts:427-428` (create path validates; update does not) | Confirmed (static) | Session + victim job/quote id | Link your PO to another tenant's job/quotation → relation-join reads can surface foreign titles/addresses |
| R-09 | Low | Three-way RBAC matrix drift (MATRIX ↔ `auth.ts` roles ↔ route strings): fail-closed owner-only surprises, dead admin powers, wrong-resource gate on test-email | `rbac.ts:11-60`, `auth.ts:40-129`, `api/settings/test-email/route.ts:20` | Confirmed (static) | Admin (test-email abuse: arbitrary-address send, 5/min) | Availability/consistency defects + minor email-abuse vector; no escalation to owner |
| R-10 | Low | `/api/events` SSE residuals (T9): skips org checks, no mid-stream session revalidation, owner-only subscription, arbitrary business when multi-owner | `api/events/route.ts` | **Fixed 2026-12-02** (mandatory MFA + per-heartbeat revalidation) — **no cross-tenant leak found** | Stolen live cookie keeps a stream only while the session and MFA state revalidate | Defense-in-depth gap; functional gaps (members get 404, no realtime) |
| R-11 | Low | Pending invitation **emails + roles** listable by any member (membership-only endpoint) | better-auth `crud-invites.mjs:525-541` | Confirmed (library) | Authenticated member | Workforce/structure disclosure inside org (recipient emails, offered roles) |
| R-12 | Low | Client-only navigation filtering; settings pages have no server-side role gate (API enforces) | `AppShell.tsx:79-87`; settings pages | Confirmed (static) | Any signed-in role via direct URL | Page shells render for members; data/mutations still blocked at API — defence rests on one layer |
| R-13 | Informational | `can()` short-circuits `role === "owner"` to `true` for **any** permission string, including typos | `rbac.ts:67`; mirror `rbac-utils.ts:59` | Confirmed | Owner only (already all-powerful) | No security impact; masks permission-string errors in owner paths |
| R-14 | Informational | Client `rbac-utils.ts` MATRIX is a hand-maintained duplicate of `rbac.ts` — divergence risk (like A-14) | `src/lib/rbac-utils.ts:17-52` | Confirmed | n/a | Nav/permission drift when one copy is edited |

---

### [High] Arbitrary custom-permission grant allows admin → owner-equivalent escalation

Status: Confirmed

Risk:
The custom-permission editor — the product's central privilege-granting feature — validates nothing server-side. The UI offers curated presets and grouped checkboxes (`rbac-presets.ts`, `TeamSettings.tsx:479-480,545-652`), but `POST /api/team-members/[id]/permissions` accepts **any string array** (up to 100 × 120 chars), writes them to `TeamMemberPermission`, and `can()` OR-merges them into every future authorisation decision (`org.ts:124-140` → `rbac.ts:75-78`). The gate is `team:update` — which the **admin** role holds (`rbac.ts:27`) — and the target `userId` comes from the request body with **no self-target prohibition**, so an admin grants permissions **to themselves**. The result is owner-equivalent power across the entire `authorizeOrg` surface while the `Member.role` column still says `admin`.

Affected Area:
- `src/app/api/team-members/[id]/permissions/route.ts:8-11` (schema: bare strings), `:54` (`authorizeOrg(…, "team:update")`), `:61-76` (no allowlist, `deleteMany` + `createMany` of caller-chosen strings), `:64-66` (missing member → HTTP 200 `{error}` instead of 404)
- `src/server/rbac.ts:66-78` — `can()` merges `customPermissions` for any `resource:action`
- `src/server/org.ts:124-140` — fresh load of **all** the caller's team permissions each request (so self-grant is live immediately)
- `src/server/rbac.ts:27` — admin holds `team:update`
- `src/lib/rbac-presets.ts` — UI-only curation (server never consults it)
- `src/components/settings/TeamSettings.tsx:479-480` — editor shown to admin (`canManage && !self && !owner`)

Evidence:
- Full route read (83 lines): Zod schema constrains only shape/length, never vocabulary.
- `rbac.ts` matrix: admin has `team:update`; member does not (member exploit requires a prior `team:update` grant — presets never include it).
- Escalation payload: admin POSTs `{"userId": "<self>", "permissions": ["settings:update","settings:manage","business:update","business:read","business:create","time-entries:create","time-entries:update","time-entries:delete","audit:read", …]}` → next request's `requireOrg` returns `customPermissions` containing them → `can(admin, "settings:update")` passes via the custom-permission branch. Owner-equivalent checks reached: `settings:update` (API keys, webhooks, time-tracking settings — `api-keys/route.ts:32`, `webhooks/route.ts:47`), `settings:manage` (SMS/Twilio config, integration secrets — `sms-config/route.ts:46`, `settings/integrations/[provider]/route.ts:57,101`), `business:*` (bank details, profile — `api/business/route.ts:22,39,69`), `time-entries:*`, `audit:read`.
- Boundary (documented, not a mitigation): better-auth's own org endpoints (`update-member-role`, `organization:update`, etc.) check `ac` statements in `auth.ts` and are unaffected by custom permissions — escalation covers the **application** RBAC surface (data, money movement config, keys), not better-auth org-role administration.
- No test exercises arbitrary-string grants (`tests/` grep: 0 posts to this endpoint).

Attack Scenario:
Admin account is compromised (phishing — T2) or an invited "admin" turns hostile. Attacker calls the endpoint directly (curl/browser fetch), self-granting `settings:update` + `settings:manage` + `business:update`. They then create an API key (`POST /api/api-keys`), rotate webhook endpoints (exfiltrating invoice events), overwrite SMS config to an attacker-controlled HTTP provider (`SMS_PROVIDER=http`), or change bank details on future invoices. The audit log records normal permission-edit events; the role column never changes; owner has no signal that admin now equals owner.

Impact:
Full vertical escalation to owner-equivalent capabilities: credential/key creation, outbound-webhook redirection, payment-detail tampering, communications hijack. Requires admin-role authentication (or any role granted `team:update`).

Reproduction / Test:
Static trace complete (all cited lines read). Safe local proof: as admin, POST self-grant of `settings:update` → then POST `/api/api-keys` → expect 200 today (should be 403). No production calls made (Production Safety Restriction applies to auth on prod; this test belongs in the unit/integration suite).

Root Cause:
Server treats the permission editor as a free-text field; the curated set exists only in the client. Classic "UI is the policy".

Recommended Fix:
1. Server-side allowlist: validate each string against an exported `GRANTABLE_PERMISSIONS` set (start from `rbac-presets.ts` union, explicitly **excluding** `settings:update`, `settings:manage`, `business:*`, `time-entries:*`, `api*`, `audit:read` unless product says otherwise).
2. Forbid self-target (`userId === session.user.id` → 403) and forbids granting to `role === "owner"` rows.
3. Require `owner` (not `team:update`) for the endpoint — grants are an owner power in the UI's mental model anyway.
4. 404 (not 200) when the target member is not found.

Regression Test:
`tests/integration/rbac-api.test.ts` additions: admin self-grant of `settings:update` → 403; grant of non-allowlisted string → 422; owner grant of allowlisted `quotation:delete` to member → 200 and member then passes `authorizeOrg`; unknown target → 404.

Verification:
After fix: the api-keys/webhooks/business PATCH tests run as a self-granted admin and expect 403.

---

### [High] Member removal broken for every role — no in-app eviction path exists

Status: Confirmed

Risk:
better-auth's `POST /organization/remove-member` requires permission `{ member: ["delete"] }` **without** the creator bypass flag (`crud-members.mjs:202-207` — compare `update-member-role` at `:304-310`, which *does* pass `allowCreatorAllPermissions: true`). The app passes its own `roles` to the plugin (`auth.ts:236-238`), replacing better-auth defaults; **none of the app roles declare a `member` resource** (`auth.ts:40-129` — resources are quotation/invoice/client/… /invitation/timeTracking, no `member`), and `hasPermissionFn` only short-circuits for creators when `allowCreatorAllPermissions` is set (`permission.mjs:7-8`). Therefore `acRoles[role].authorize({member:["delete"]})` fails for **owner, admin and member alike** → 403 always. The team-settings Remove button (`TeamSettings.tsx:293-317,664`) is consequently dead for everyone; the UI hides it in most cases, masking the 403. There is also **no** user/account-deletion endpoint anywhere (§5 A-11) — so the only ways to evict someone are direct DB surgery.

Affected Area:
- `node_modules/better-auth/dist/plugins/organization/routes/crud-members.mjs:202-207`
- `node_modules/better-auth/dist/plugins/organization/permission.mjs:2-11`; `has-permission.mjs:6-29`
- `src/server/auth.ts:40-61,63-129,236-238` (`ac` + `roles` lack `member`; plugin receives them)
- `src/components/settings/TeamSettings.tsx:293-317` (calls `authClient.organization.removeMember`)
- Cross-ref: §5 A-11 (account deletion disabled), §6 checklist "stale permissions / deleted-user access"

Evidence:
- Library reads quoted above; `permission.mjs:8` condition proven false for remove-member's call site (flag absent from input).
- App roles proven to lack `member` (full read of `auth.ts:40-129`).
- Contrast: `update-member-role` works for owner via the flag (`crud-members.mjs:308`) — verified owner-only, member/admin blocked (`:304-310`), creator-role guards at `:292` — so role management is sound while removal is not.
- Positive control: if a `Member` row is deleted manually, access dies on the next request (`org.ts:102-105` re-reads membership fresh) — the model is fine; only the endpoint is broken.
- No test exercises `removeMember` (tests grep: 0).

Attack Scenario:
Not attacker-triggered — a **control failure**: a member's laptop is stolen, or an employee leaves angrily. Owner clicks Remove → error. Support confirms the only fix is `DELETE FROM "Member" …` on Neon. Until then the ex-employee retains full session access for the session lifetime, with idle-timeout caveats from §5 A-02 (API routes bypass idle anyway).

Impact:
Revocation control non-operable; offboarding/compliance (GDPR worker-rights, customer contracts) relies on DB access; compounds §5 A-11 (no account deletion). Severity High: the §6 checklist item "deleted-user access" has **no working implementation**.

Reproduction / Test:
Static trace (above). Local functional test: owner calls `authClient.organization.removeMember({ memberIdOrEmail })` → expect `UNAUTHORIZED / YOU_ARE_NOT_ALLOWED_TO_DELETE_THIS_MEMBER`. Not executed against production.

Root Cause:
App replaced better-auth's default roles without declaring the `member` resource those roles' built-in endpoints expect; the removal endpoint lacks the creator-bypass flag the sibling endpoints have.

Recommended Fix:
1. Add `member: ["create","update","delete"]` to the `ac` statements and to the owner (and optionally admin) role in `auth.ts` — restores `remove-member` (and `remove-team-member`, which has the same shape at `crud-team.mjs:723-728`).
2. Alternatively pass `allowCreatorAllPermissions: true` semantics by wrapping removal in an app-owned endpoint that deletes the Member row directly (tenant-scoped) with audit — keeps policy in app code.
3. Add the e2e/unit test regardless of route chosen.

Regression Test:
Integration: owner removes member → member's next `requireOrg` → 403; removed member's session cannot read data. Admin cannot remove owner. Member cannot remove anyone.

Verification:
Team UI remove flow works; DB row gone; audit row written.

---

### [Medium] Cross-tenant audit disclosure via `businessId: null` rows

Status: Confirmed (with one disproven sub-claim — see Risk)

Risk:
`GET /api/audit` deliberately widens the query to `OR: [{ businessId }, { businessId: null }]` (`route.ts:76-78`, comment: "correct for a single-operator deployment; re-scope if multi-tenant ever ships"). The product **is** multi-tenant (isolation suite, per-tenant orgs). Rows with `businessId: null` are the global `auth.*` events written by the auth wrapper **without any tenant scoping** (`auth/[...all]/route.ts:40,50,59,68,77,84,88` — only `action`, `ip`, optional `metadata`). Any tenant's owner/admin (`audit:read`) therefore reads **every other tenant's** sign-in success/failure/rate-limit/bot-challenge activity with **source IPs and timestamps** (page 1..n, filterable by action/time). Correction to first-pass analysis: those rows carry `userId: null`, so the response shows `userName: "System"`, `userEmail: null` (`route.ts:112-113`) — **email disclosure does not occur**; exposure is activity + IP.

Affected Area:
`src/app/api/audit/route.ts:61-123` (esp. 76-78, 99, 112-118); `src/app/api/auth/[...all]/route.ts:40-88`; `src/server/audit.ts:33-61` (`businessId: input.businessId ?? null`); portal `challenge_failed` likewise (`portal/auth/request-link/route.ts:50`).

Evidence:
Full reads quoted. Filter UI also lets an attacker pivot: `action=auth.signin` prefix filter across all tenants.

Attack Scenario:
Tenant A's owner opens `/settings/audit`, observes global auth traffic: "sign-in failures spiked from IP 203.0.113.9 at 02:14" — reconnaissance against tenant B's users, or confirmation that a targeted victim account exists/signed in. Cross-tenant correlation of IPs with any later data events.

Impact:
Cross-tenant security-activity and IP disclosure (privacy + recon aid). No emails, no payloads. Moderate impact, trivial exploitation (read the page).

Reproduction / Test:
Static; local: insert `auth.signin_success` row with `businessId: null`, query audit as another tenant's owner → row returned.

Root Cause:
Single-operator design comment never revisited; `businessId: null` used as "global" without a visibility rule (e.g. restrict null-rows to row-owning userId, or partition auth events per-org).

Recommended Fix:
Scope null-tenant rows to the requesting user (`OR: [{ businessId }, { businessId: null, userId: session.user.id }]`), or write auth events against the user's org when known, or drop `businessId: null` from the where entirely and give auth events their own surface.

Regression Test:
Integration: tenant A owner's audit list contains zero rows whose `businessId` is null **and** `userId` is not A's; unit: where-builder test.

Verification:
After fix, seeded cross-tenant auth rows invisible to the other tenant.

---

### [Medium] Cross-tenant calendar-event write via unvalidated `calendarEventId`

Status: Confirmed

Risk:
`startTimeEntry` accepts `calendarEventId` from the request body, stores it on the new `TimeEntry` without any ownership check (`time-tracking.ts:156-157`), then — if present — loads the event with `findUnique({ where: { id } })` **omitting `businessId`** (`:174-177`) and updates it (`:190-193`) when its status is `EN_ROUTE`/`ON_SITE`, writing `enRouteStartedAt`/`onSiteStartedAt` and **departure/arrival latitude/longitude** from the caller. The `jobId` field is likewise stored unvalidated (`:157`). This violates the repo's own `{ id, businessId } → 404` convention that `tests/integration/isolation.test.ts` enforces everywhere else (T1 materialised).

Affected Area:
`src/server/time-tracking.ts:152-198`; route `POST /api/time-entries` (guard `requireOrg` + `authorizeOrg("time-entries:create"/* timeTracking:create drift — see R-09 */)`, tenant-scoped otherwise).

Evidence:
Full read of the function; compare the correctly-scoped pattern elsewhere (e.g. `purchase-orders.ts:409-412`). No test covers `calendarEventId` validation (time-tracking tests grep: 0).

Attack Scenario:
Attacker (any tenant) obtains a victim event id — cuid, so not guessable at scale, but leakable via logs/screenshots/shared calendars, or via a former member's memory. Attacker starts timers with `calendarEventId = victimEvent` while the victim's field worker has the event in `EN_ROUTE`/`ON_SITE` → attacker overwrites operational timestamps and plants attacker GPS coordinates on the victim's job timeline (audit-trail integrity, worker-tracking data poisoning).

Impact:
Cross-tenant write of job-tracking metadata (times, GPS). Limited columns, id-knowledge precondition → Medium.

Reproduction / Test:
Static; local integration: tenant A `POST /api/time-entries` with tenant B's `calendarEventId` → today updates B's event (bug); after fix → event untouched / 404-style rejection.

Root Cause:
Post-check violation: `calendarEvent` loaded/written by primary key only; FKs accepted from body without the validation the create path uses for suppliers/quotations.

Recommended Fix:
`findFirst({ where: { id, businessId } })`; skip the update (or 404) when absent; validate `jobId` the same way `jobId` is validated on other time-entry paths; optionally validate `calendarEventId` *before* creating the TimeEntry so the row isn't written with a dangling cross-tenant FK.

Regression Test:
Isolation suite addition: cross-tenant `calendarEventId` → no `CalendarEvent` mutation, `TimeEntry.calendarEventId` null or rejected.

Verification:
Fix + isolation test green.

---

### [Medium] Cross-org team-member PII read — `getTeamMembers` skips org check

Status: Confirmed

Risk:
`GET /api/team/[teamId]/members` runs `requireOrg` + `authorizeOrg("team:read")` (member holds `team:read`, `rbac.ts:45`) then calls `getTeamMembers(teamId)`, which queries `{ where: { teamId } }` with **no `organizationId` constraint** and returns each member's `id, name, email, image` (`teams.ts:141-149`). The route never compares `team.organizationId` to `orgCtx.orgId`. Contrast `requireTeamMembership` immediately above (`teams.ts:125-138`), which does it correctly.

Affected Area:
`src/server/teams.ts:140-149`; `src/app/api/team/[teamId]/members/route.ts:8-18`; checklist item "cross-account data access".

Evidence:
Both files read in full (quoted above). No test covers foreign-team access (`tests/unit/teams*.test.ts` grep shows org checks for `setActiveTeam` but not for `getTeamMembers`).

Attack Scenario:
Member of org A needs org B's `teamId` (cuid — from a leak, a screenshot, prior membership, or support ticket). They request it while signed into org A → receive names + emails of B's entire team. Emails are the valuable asset (phishing recon, workforce mapping).

Impact:
Cross-tenant PII (identity + email) disclosure; precondition of a known teamId keeps it at Medium.

Reproduction / Test:
Static; local: seed two orgs, call route with foreign teamId → returns members today; after fix → 404.

Root Cause:
ID taken from URL trusted as implicitly scoped; classic IDOR, prevented everywhere else by the DAO convention but not applied here.

Recommended Fix:
`db.team.findFirst({ where: { id: teamId, organizationId: orgCtx.orgId } })` before member fetch (or filter `teamMember` by `team: { id: teamId, organizationId }`); 404 otherwise.

Regression Test:
Isolation-suite addition: cross-org teamId → 404; same-org teamId → 200.

Verification:
Fix + test green.

---

### [Medium] GDPR erasure (and export) gated by `client:read` — any member can irreversibly redact a client

Status: Confirmed

Risk:
`POST /api/privacy/erasure` calls `authorizeOrg(orgCtx, "client:read")` (`route.ts:20`) — permission every base member holds (`rbac.ts:43`). On success it invokes `redactClientData(...)` (`:28`), an **irreversible** PII redaction (HMRC-compliant financial retention, personal data removed — comment `:12-14`), rate-limited 10/min and audited (`:25-35`) but authorised at the wrong tier. `POST /api/privacy/export` uses the same `client:read` gate (`privacy/export/route.ts:18`) and returns the client's full dossier.

Affected Area:
`src/app/api/privacy/erasure/route.ts:15-40`; `src/app/api/privacy/export/route.ts:18`; matrix `rbac.ts:43` (`client:read` for member).

Evidence:
Both routes read; matrix confirms member grants `client:create/read`. `redactClientData` is tenant-scoped (isolation suite "scopes GDPR erasure to the owning tenant") — the defect is **role**, not tenant.

Attack Scenario:
Lowest-privilege member (or a member with only the "Read Only" preset, which includes `client:read`) calls erasure on key clients → customer PII destroyed → commercial/relationship damage and a GDPR incident **by the org's own staff**, unauthorised by owners. Or a compromised member performs it as destruction cover.

Impact:
Irreversible data destruction by unintended role; export gives member full dossiers (softer). Rate limit and audit slow, but do not prevent.

Reproduction / Test:
Static; local: member-role session POST erasure → expect 403 after fix (200 today).

Root Cause:
Wrong permission chosen at wiring time (`client:read` reused as "can see client, therefore can act"); no dedicated `gdpr:erase`/`client:delete` gate.

Recommended Fix:
Gate erasure on `client:delete` (owner/admin only in matrix) or a new `gdpr:erase`; gate export similarly (or explicitly decide members may export — then document). Update matrix comments.

Regression Test:
rbac-api suite: member POST `/api/privacy/erasure` → 403; owner → 200 with tenant scoping intact.

Verification:
Fix + tests green.

---

### [Medium] 24 methods trust membership alone — permission layer absent (vertical escalation inside org)

Status: Confirmed (complete 218-file sweep)

Risk:
`requireOrg()` proves authentication + org membership but is **not** an authorisation decision. 194 route files pair it with `authorizeOrg`; the following do not, and several are state-changing or expose owner/admin-class data to any member (lowest role). All remain tenant-scoped (`businessId`), so this is **vertical only** — no horizontal escape.

Affected Area / table (all verified by file read):

| Endpoint | Method | Missing permission (intent) | Member escalation? |
|---|---|---|---|
| `tax-quarters/[id]/expenses/[expenseId]` | PUT/DELETE (`:14,:42`) | `expense:update` / `expense:delete` | **Yes — DELETE** (member lacks `expense:delete`, `rbac.ts:46`) |
| `import/providers/[provider]/{connect,disconnect,import,callback,status}` | GET/POST (no `authorizeOrg` in folder — grep 0) | `settings:manage` | **Yes** — any member can disconnect/re-point the org's accounting OAuth or run imports. *Connect leg currently dead via A-03 (SQL bug); disconnect/import/status of existing connections still live* |
| `settings/integrations` GET; `settings/integrations/[provider]` GET (`:11`; `:32`) | GET | `settings:read` | **Yes** (member lacks `settings:read`) — integration presence probe (output redacts secrets) |
| `invoices/[id]/interest` (`:9`) | GET | `invoice:update` (read-side) | Minor — member lacks `invoice:update`, gets interest figures |
| `recurring-invoices/sweep` (`:8`) | GET | `recurringInvoice:update`/`invoice:update` | Minor — member triggers state-changing sweep (creates invoices on schedule) |
| `routes` (`:9`) | GET | `job:read` | No — member holds `job:read` (documented as OK) |
| `invoices|quotations|credit-notes|purchase-orders/[id]/pdf`, `receipts/[id]/image` | GET | `*:read` | No — member holds the read perms (documented OK) |
| `notifications`, `notifications/preferences` | GET/PATCH/PUT | none (self-scoped) | No — by design |
| `stripe/onboarding/return` | GET | `settings:update` | Minor — any member completes sync |
| `jobs/cost-summary` | GET | `job:read` | No (member holds it) |

Evidence:
Folder-wide grep for `authorizeOrg` under `import/providers` → 0 files; individual route reads quoted for expense/interest/sweep/routes/integrations. The inventory was produced exhaustively (all 218 route files classified: 13 public-with-own-gate, 8 session-only, ~194 guarded, 24 unauthorised among guarded).

Attack Scenario:
Member (possibly only a "Field Worker" preset user) PUT/DELETEs tax-quarter expenses, disconnects Xero mid-month-end, or reads integration state — all without owner's `settings:*`/`expense:delete` intent. Combined with R-01's grant surface, a malicious insider needs no owner action.

Impact:
Policy bypass, operational sabotage, consistency failure of the RBAC promise ("UI hides it, server allows it"). No cross-tenant data movement.

Reproduction / Test:
Static enumeration + per-route reads; local member-role calls listed above → 200 today.

Root Cause:
Guards added opportunistically; no lint/CI rule asserting `requireOrg` ⇒ `authorizeOrg` (except self-scoped routes).

Recommended Fix:
Add `authorizeOrg` per the intent column (expense DELETE → `expense:delete`; providers → `settings:manage`; integrations GET → `settings:read`; interest → `invoice:read`; sweep → `invoice:update`). Add a **repo lint/test rule**: every exported handler in `src/app/api/**/route.ts` must call `authorizeOrg` or appear on an explicit allowlist (notifications, events, portal, v1, webhooks, cron, health, auth, share, stripe return…).

Regression Test:
rbac-api additions: member DELETE tax expense → 403; member GET integrations → 403; allowlist-test asserting coverage.

Verification:
Fix + new guard-coverage test green.

---

### [Medium] Purchase-order update attaches foreign `jobId`/`quotationId`

Status: Confirmed

Risk:
`updatePurchaseOrder` validates `supplierId` against `businessId` (`purchase-orders.ts:418-424`) but assigns `input.jobId` / `input.quotationId` **verbatim** (`:427-428`) — no `findFirst({ id, businessId })`. The **create** path does validate them (repo-internal comparison at ~:337-350). Result: tenant A's DRAFT PO can point at tenant B's job/quotation. Prisma relation reads on the PO (title, address, quote numbers through `job`/`quotation` includes) can then surface foreign-tenant data to tenant A; conversely tenant B's job views that join POs may show tenant A's rows depending on query direction.

Affected Area:
`src/server/purchase-orders.ts:401-433` (esp. 427-428); DRAFT-only precondition `:413-415`.

Evidence:
Read in full; create-path contrast noted; isolation suite does not exercise PO FK updates (grep).

Attack Scenario:
Attacker with a victim `jobId` (cuid; leak/insider) PATCHes their own DRAFT PO setting `jobId` to it → subsequent PO detail renders victim job metadata; victim's job page (if it includes POs by jobId only) may render attacker's PO lines.

Impact:
Cross-tenant FK integrity break with read-side leakage potential → Medium (id precondition).

Reproduction / Test:
Static; local: cross-tenant PATCH → FK persisted today; after fix → 404 "Job not found".

Root Cause:
Partial validation — supplier checked, job/quotation forgotten on the update branch.

Recommended Fix:
Mirror create-path validation for both FKs on update (and audit the create path's exact lines when fixing).

Regression Test:
Isolation suite: cross-tenant `jobId`/`quotationId` on PO update → 404, no row change.

Verification:
Fix + isolation green.

---

### [Low] Three-way RBAC matrix drift; wrong-resource gate on test-email

Status: Confirmed

Risk:
Three sources of truth disagree: (1) `rbac.ts MATRIX` (app API), (2) `auth.ts roles/ac` (better-auth org endpoints), (3) the strings routes actually check. Consequences, both fail-closed except one:

- **Owner-only-in-effect (availability bug):** routes check `settings:update`, `settings:manage`, `business:read|create|update`, `time-entries:*`, `invoices:send`, `quotations:send`, `gdpr:*`, `supplier:create`, `purchaseOrder:create`, `tax:update` — none exist in MATRIX for admin/member → only owner passes (`can()` unknown-string → false, `rbac.ts:68-73`). Admin sees business-settings UI but every save 403s; nav shows time-tracking to members who then 403 on `time-entries:*` despite MATRIX granting `timeTracking:*` (name mismatch).
- **Dead power:** MATRIX grants admin `team:delete` (`rbac.ts:27`) — zero routes check it; `auth.ts` admin role lacks `team:delete` (`:92`) → admin can never delete teams (better-auth `remove-team` needs it).
- **Wrong resource (abuse vector):** `POST /api/settings/test-email` gates on `invoice:update` (`test-email/route.ts:20`) — **admin** holds `invoice:*` → admin can send emails to **any address** at 5/min (payload fixed "test" content, sender = org's domain). Wrong resource, minor phishing/annoyance abuse from a semi-trusted role.

Affected Area:
`src/server/rbac.ts:11-60`; `src/server/auth.ts:40-129`; `src/lib/rbac-utils.ts:17-52` (same drift, client copy); routes listed above; `api/settings/test-email/route.ts:20`.

Evidence:
Matrix and roles read in full; string usage counts from the 218-route sweep; test-email route read.

Attack Scenario / Impact:
No owner escalation. Admin (or member via UI confusion) sends unsolicited mail under the company's From address; otherwise operators experience mysterious 403s and conclude RBAC is "broken", inviting ad-hoc workarounds.

Reproduction / Test:
Static; local: admin PATCH `/api/business` → 403 today while UI shows the form; admin POST test-email → 200.

Recommended Fix:
Single-source the permission vocabulary (generate MATRIX + `auth.ts` roles from one module, or test-assert equality both ways); rename route checks to MATRIX names (`timeTracking:*` or rename MATRIX); add `settings:manage` or dedicated `email:test` for test-email, owner/admin only; drop or implement admin `team:delete`.

Regression Test:
Unit: test asserts every string passed to `authorizeOrg` across `src/app/api` exists in MATRIX (and vice-versa for documented exceptions); test-email permission test.

Verification:
Drift test green; admin can save business settings **if** that's the product decision (else UI must hide the form).

---

### [Low] SSE `/api/events` residuals after T9 verification (no leak found)

Status: Confirmed — threat T9 assessed, cross-tenant leak **not** reproduced

Risk:
The stream uses lightweight auth (`events/route.ts`): session + email-verified + **mandatory MFA** (`sessionHasMfa`) + `business.findFirst({ ownerId })`, explicitly skipping `requireOrg` (5+ DB queries, mobile timeouts). Verified behaviour: fan-out is keyed by the subscriber's **own** `ownerId` business (`broadcast.ts` `Map<businessId, …>`), payloads are `{type, domain, id}` only, no record bodies → **no cross-tenant leak path found**. Residuals at audit time: (a) no 2FA (`REQUIRE_2FA`) check — remediated 2026-12-02: MFA is mandatory and the stream asserts `sessionHasMfa`; (b) **no mid-stream revalidation** — remediated: per-heartbeat revalidation closes revoked/logged-out streams; (c) non-owner org members get 404 → no realtime for staff (functional); (d) multi-business owner: `findFirst` without `orderBy` picks an arbitrary business (nondeterminism); (e) logs `businessId`/`userId` per connect — acceptable.

Affected Area:
`src/app/api/events/route.ts` (full file read); `src/server/broadcast.ts`; threat TB-3b / T9.

Evidence / Attack Scenario:
Payload domains enumerated (business/calendar/clients/invoices/jobs/mileage/quotations/time-entries) — UUIDs only. Stolen-cookie attacker opens SSE once and keeps receiving ID-level change pings without ever passing the 2FA/requireOrg gates that §5 A-02 shows are otherwise the only 2FA chokepoints. Impact bounded by payload contents.

Impact:
Defence-in-depth gap + minor functional defects; no demonstrated data exposure → Low (T9 closed as "verified, residuals logged").

Reproduction / Test:
Static trace of guard → ownerId resolution → broadcast map. Live stream test: Not Executed (production); local e2e feasible.

Recommended Fix:
Add the same lightweight MFA check used elsewhere (mandatory now — `sessionHasMfa`); re-validate session on heartbeat (every 30 s, reuse connection close); `orderBy: { createdAt: "asc" }` for multi-business determinism; consider closing streams on `revokeOtherSessions`.

Regression Test:
Unit: heartbeat closes stream when session revoked; a session that has not completed MFA → 403 on connect.

Verification:
Sign out while connected → stream closes within one heartbeat.

---

### [Low] Pending invitations listable by any member

Status: Confirmed
better-auth `GET /organization/list-invitations` authorises by **membership only** (`crud-invites.mjs:525-541` — no `invitation:create`-family check, unlike create `:95-100` and cancel `:438`). Response includes each invitee's **email** and offered **role**. Any member (lowest role) can enumerate who is being hired/onboarded and at what level. Combined with R-05 (member PII), it maps the org's people structure. Abuse otherwise sound: create requires `invitation:create` (owner/admin), only-creator may set owner role (`:123`), accept requires exact verified email match (`:269-274`), 48 h expiry, caps — all §5-verified. Recommended: gate listing on `invitation:create` or `team:read`+owner/admin, or redact emails for non-managers. Regression: member list-invitations → 403/redacted.

### [Low] Client-only navigation filtering; settings pages lack server-side role gates

Status: Confirmed
Nav items filter client-side (`AppShell.tsx:79-87` via `can(role, item.permission, perms)`); settings pages (`/settings`, `/settings/team`, `/settings/security`, `/settings/sessions`) render without `requireOrgPage` role checks (only `/settings/audit/page.tsx:7` and the app layout call it). Direct URLs therefore show page shells to members; **all data/mutation still enforced at the API** (sweep found no mutation whose sole gate is client-side — except R-01's allowlist, which is server-accepted-but-unvalidated, and R-02's inverted case). Defence-in-depth: add server-side role redirects for owner/admin-only settings tabs. Note the client `can()` is a **second copy** of the matrix (R-14).

### [Informational] Owner short-circuit accepts any permission string
`can()` returns `true` unconditionally for `role === "owner"` (`rbac.ts:67`, `rbac-utils.ts:59`) — including misspelled checks that were meant to deny. By design (owner is all-powerful); worth a dev-mode warning on unknown strings. No exploit (owner already maximally privileged).

### [Informational] Client/server matrix duplication
`src/lib/rbac-utils.ts` re-implements MATRIX + `can()` by hand for browser use (needed to avoid `server-only`). Identical today (diff-verified during this audit); will silently drift — same class as §5 A-14. Recommended: codegen one from the other, or a unit test asserting the two matrices deep-equal.

---

## Verified-clean inventory (§6 checklist coverage)

| Check | Result | Evidence |
|---|---|---|
| IDOR/BOLA on app CRUD (quota/clients/invoices/…) | ✅ `{ id, businessId } → 404` DAO convention; **proven** by `tests/integration/isolation.test.ts` ("rejects every cross-tenant read by ID with 404") + `rbac-api.test.ts:883-949` ownerA↔ownerB matrix; full-file spot checks: job-costing, receipts, suppliers, webhooks, api-keys, assets, tax-quarters, floor-plans, bank-import (post-check pattern), recurring-invoices, v1/* | exceptions found = R-04, R-05, R-08 only |
| Horizontal privilege (tenant escape) elsewhere | ✅ no route reads `businessId`/`orgId` from unverified body/query (grep sweep); `import/status/[jobId]` explicit businessId check; stripe webhook `businessId` signature-gated | sweep evidence above |
| **Portal IDOR (T8)** | ✅ every portal query filtered by `clientId` **and** `businessId` from `PortalContext` (`portal-queries.ts:90-417` — dashboard/detail/list/jobs all include both); context from DB-validated `ClientSession` token, never client-supplied (`portal-auth.ts:17-22`, `client-auth.ts:141-178`); portal-disabled/deleted client kills session (`:167-171`); magic token single-use atomic (`:95-99`); `tests/integration/portal-api.test.ts` | **T8 closed: no cross-client read found** |
| Session-only routes (`requireApiUser`) | ✅ all 5 self/ownerId-scoped: `onboarding/setup`, `quotations duplicate/requote` (ownerId→business then businessId scope), `settings/email-status` (self), attachments `[attachmentId]` (findFirst `{id,businessId}`) | file reads via sweep |
| Public routes (13 methods) | ✅ each has a non-session gate: health probes (documented), auth catch-all, portal magic (Turnstile+limits), share tokens (192-bit capability → §16), Stripe signature, `WEBHOOK_SECRET`, `CRON_SECRET` + `secretsEqual` | per-route table (sweep §2) |
| Role claims not client-controlled | ✅ role read fresh from `Member` row per request (`org.ts:102-105,153`); no JWT/role-in-cookie; request bodies' `role` fields only on invite → constrained by better-auth creator-role guard (`crud-invites.mjs:123`) and role-update is owner-only | quoted |
| Stale permissions | ✅ structurally impossible — `Member.role` and `customPermissions` re-queried every request (`org.ts:102-140`); cookie cache (60 s) caches session, not membership | — |
| Removed-member access (if row deleted) | ✅ immediate 403 on next request (`org.ts:102-105`); portal equivalent kills session (`client-auth.ts:167-171`). *(The inability to delete the row = R-02)* | — |
| Vertical escalation: member → admin/owner role | ✅ `update-member-role` owner-only via `allowCreatorAllPermissions` + creator guards (`crud-members.mjs:286-310`); admin/member cannot set/alter owner role; unknown roles rejected (`:311-329`) | library read |
| Invitation abuse | ✅ create owner/admin only (`invitation:create`), only-creator may invite owner role (`crud-invites.mjs:123`), accept = exact verified email match (`:269-274`), 48 h expiry, non-recipient rejected, cancel gated; role in invite body not trusted blindly | library reads (§5+§6) |
| `organization:update` mass assignment | ✅ endpoint denies all app roles (`crud-org.mjs:119-124`) — no path to rename/org-option tampering | library |
| Org/team switching | ✅ `activeOrganizationId` from session but membership re-verified each request; `setActiveTeam` validates team∈org + team membership (`crud-team.mjs:436-439`); `requireOrg` re-validates `activeTeamId` (`org.ts:114-121`); `setActiveTeam` wrong-org rejected (`tests/unit/team-scope.test.ts`) | — |
| API keys | ✅ creation `settings:update` (owner-only-in-effect), SHA-256 at rest, revocable/expiry, tenant = key's `businessId`, scope-checked (`v1/auth.ts`, `api-keys.ts:98-118`) | — |
| Admin/hidden/debug routes | ✅ **no** `/api/admin`, `/api/debug`, `/api/test`, `/api/dev` (directory listing); `scripts/*` CLI-only, not HTTP-routed | — |
| Client-only restrictions → server counterpart | ✅ invite form ↔ `team:create`; role dropdown ↔ owner-only better-auth check; cancel-invite ↔ `invitation:cancel`; bank/business/SMS/integration saves ↔ owner-only permissions. **Exceptions: R-01 (UI is the policy), R-02 (inverted), R-12 (page shells)** | cross-check table |
| Permission strings never widen via body elsewhere | ✅ only endpoint accepting permission strings is R-01's; `team/invite` body `role` constrained by library | — |
| Test coverage proving the above | ✅ `rbac-api.test.ts` (matrix per role, requireOrg 401/400/403, per-route role behaviour, cross-tenant 404s, member CANNOT delete), `isolation.test.ts` (reads/writes/lists/creates/email/erasure scoping), `tests/unit/rbac.test.ts`, `team-settings.test.tsx` (UI gates), `portal-api.test.ts`, `team-scope` (wrong-org rejection), e2e `rbac.spec.ts` (owner happy-path + redirects) | file names + case names quoted |

**Coverage gaps found (for §26/§28 test backlog):** R-01 grant validation, R-02 removal endpoints, membership-only mutation denials (tax expense delete, integrations, providers), R-03 audit null-tenant, R-04/R-05/R-08 cross-tenant negative cases, guard-coverage allowlist test, MATRIX↔`auth.ts` equality, client/server matrix equality, SSE heartbeat revocation, e2e admin/member journeys (only owner exercised).

Threat-model cross-check: **T1** — mostly mitigated by convention+suite; three real exceptions filed (R-04/05/08). **T7** — one real vector (R-01); role-column escalation blocked (verified-clean). **T8** — closed clean (portal `clientId+businessId` everywhere). **T9** — closed with residuals (R-10). **T5** partial overlap with §5 A-02 (SSE bypasses the idle gate too — noted in R-10). Threat-model TB-3 claim "missing authorizeOrg on new/obscure route" — quantified: 24 methods (R-07).

## Safety-gate compliance log (§0)

- Local/read-only throughout: source, installed package source, greps/globs, test files. **Zero HTTP requests** to production or local servers; no sign-ins, no payloads sent, no data written anywhere (DB untouched — no EXPLAIN even).
- No config/secret changes; no secret values printed (emails appearing in quoted source are code fixtures, not credentials).
- No application code modified — this report + session-state update only; gates re-run after (see below).
- Live exploitation (member-role mutation attempts against prod, SSE connection, cross-tenant probes) marked **Not Executed — Production Safety Restriction**; safe local equivalents specified per finding.
- Two explore subagents used for inventory completeness; **every finding above was re-verified line-by-line by this auditor**, including one correction: initial cross-tenant-email claim for R-03 was disproven (`auth.*` rows carry `userId: null`) and downgraded accordingly.

## Immediate actions for the operator

1. **R-01 first** — until fixed, treat every `admin` account as owner-equivalent; review `TeamMemberPermission` rows for unexpected grants (safe SQL count by permission string; do not paste user emails).
2. **R-02** — until fixed, document the DB-eviction runbook (Member row delete + session note) and/or apply the one-line `ac` fix; verify with a test before relying on it in an incident.
3. **R-03** — re-scope audit query before any multi-tenant customer onboarding (the code comment itself flags this).
4. **R-04/R-05/R-08** — small, mechanical `{ id, businessId }` fixes; fold into the next code change with isolation-suite additions.
5. **R-06/R-07** — permission wiring pass (erasure/export tier; `authorizeOrg` on the tabled methods) + the guard-coverage lint/test.
6. Carried: **S-02 password rotation still OPEN** (§4); §5 A-01…A-14 fixes not yet approved/applied (user deferred).

## Open questions carried forward

- **Product intent** for admin: should admin be able to save business settings / manage integrations (matrix says no, UI says yes — R-09)? Owner decision needed before "fixing" drift either direction.
- Should `list-invitations` emails be visible to members by design? (R-11 product call.)
- Is multi-owner/multi-business a real state? (`/api/events` `findFirst` arbitrary pick — R-10(d); `Business` unique per org suggests rare.)
- *(from §5, still open)* Turnstile keys on the host?; single-entry X-Forwarded-For + trusted-proxy CIDR; access-log query-string retention.
- *(from §4, still open)* CI `secrets.DATABASE_URL` target (§21); `SENTRY_DSN` set? (§18); host env inventory (§21); S-02 rotation.

---

## Remediation status (2026-09-23, after report)

User approved §6 fixes ("Approve all fixes"). Applied + gated (lint ✓, typecheck ✓, **1426 tests / 103 files** green — baseline was 1398/102):

| ID | Status | Change |
|---|---|---|
| R-01 | **Fixed** | New `src/lib/rbac-grantable.ts` (`GRANTABLE_PERMISSIONS` = groups ∪ visibility ∪ presets); permissions route: owner-only POST (`role !== "owner"` → 403), self-grant → 403, non-allowlist → 422, unknown target → 404; TeamSettings `canEditPerms` owner-gates Shield editor + remove button |
| R-02 | **Fixed** | `member: ["create","update","delete"]` added to `ac` + owner role in `src/server/auth.ts` (admin removal now 403, matching owner-only UI) |
| R-03 | **Fixed** | Audit where → `OR: [{ businessId }, { businessId: null, userId: caller }]` |
| R-04 | **Fixed** | `startTimeEntry` validates `calendarEventId`/`jobId` via `findFirst({id, businessId})` → 404; update-path job lookup org-scoped |
| R-05 | **Fixed** | `getTeamMembers(teamId, organizationId)` org filter; route 404s teams outside caller's org |
| R-06 | **Fixed** | Erasure → `client:delete`; export → `client:update` |
| R-07 | **Fixed** | `authorizeOrg` added to all 24 methods (tax expense, import providers, integrations, sweep, interest, routes, cost-summary, invoice/quote/credit-note PDFs, receipts image, PO PDF broken call repaired). Documented allowlist: `import/status/[jobId]` (manual businessId check), notifications ×2 (self-scoped), stripe onboarding return (requireOrg + own-business refresh), `api/events` (custom session+2FA+ownership auth, never calls requireOrg) |
| R-08 | **Fixed** | `updatePurchaseOrder` validates jobId/quotationId `{id, businessId}` → 404; null clears allowed |
| R-09 | **Partially fixed** | `email:test` permission added owner+admin in both MATRIXs; test-email route → `authorizeOrg(..., "email:test")`. Remaining: admin business/settings matrix normalization = product call (open question below) |
| R-10 | **Fixed** | `/api/events`: mandatory-MFA (`sessionHasMfa`) + emailVerified on connect; per-heartbeat `validate` closure re-runs session/MFA/emailVerified/ownership; deterministic `orderBy: { createdAt: "asc" }`; broadcast `Connection.validate` + drop + empty-bucket prune |
| R-11 | Documented | Product call unchanged |
| R-12 | Documented | — |
| R-13 | Documented | — |
| R-14 | **Fixed** | Both MATRIXs exported; deep-equal unit test; admin visibility list synced (restores admin sidebar nav) |

Regression tests: `tests/unit/authz-remediation.test.ts` (guard-coverage scan over all 218 route files, permission-literal drift vs matrix + owner-only-effect list, client/server MATRIX deep-equal, GRANTABLE exclusions); `tests/integration/rbac-api.test.ts` PART 7 (R-01 grant matrix, R-06 tiers, R-05 cross-org 404, R-03 null-tenant scoping); `time-tracking.test.ts` R-04 FK cases; `purchase-orders.test.ts` R-08 FK cases; `audit.test.ts` + `team-settings.test.tsx` updated for new scoping/owner-only gates.

---

*Section 6 complete (report + fixes). Next: §7 Multi-Tenant Isolation Audit — will re-verify the R-04/R-05/R-08 class systematically across all 218 routes + portal/share/`v1` rails, confirm the isolation suite's guarantees, and probe remaining join-read directions — await operator "go".*
