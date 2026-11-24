# Section 15 — AI / LLM Security Audit (QuotetoTax)

> Per `docs/Master Security Audit.md` **§15 "AI / LLM Security Audit"** (lines 590–622), findings format §30, severity §29, false-positive control §29/§31. Method: full inventory sweep of every AI surface — `/api/ai` (`runAiAction`/`runOfflineAction`), floor-plan detection (`detectRoomsFromFloorPlan` → vision provider) and generation (offline), receipt OCR (`processReceiptOcr` → `runReceiptOcr`), provider chain (`provider.ts`/`providers.ts`), output schemas (`AI_SCHEMAS`, `detectionResultSchema`, `aiReceiptOcrSchema`), the `AiGeneration` audit table, privacy mode (`aiPrivacyMode`), and the owner review gates (`aiWarningsJson`) — static analysis plus unit-level regression tests. Execution safety gate §0 observed: **no live LLM/vision requests were made during this audit** — all tests mock the provider layer and no configuration or secret values were printed. Collected 2026-09-25 (working tree, after §14). Suite baseline at collection **1659/129 green**; final **1685/131 green** (lint ✅, typecheck ✅). **Fixes implemented in this pass: AI-01…AI-07.** AI-08 verified OK, AI-09 documented.

Covers §15's checklist: prompt injection; indirect prompt injection; malicious user instructions; untrusted document content influencing system instructions; cross-user/cross-tenant prompt leakage; system-prompt disclosure; tool/function-calling abuse; excessive agent permissions; unsafe tool execution; SSRF through AI tools; arbitrary URL fetching; code execution; data exfiltration through model outputs; model-generated actions without sufficient authorisation; insecure AI-generated SQL/HTML/code; output validation failures; runaway token/API costs; abuse of expensive AI endpoints; missing per-user/tenant quotas; logging of sensitive prompts/responses; provider retention — with §15's closing rule *treat all model output as untrusted input unless explicitly validated and constrained*. Builds on §14 (**PAY-…**, not re-proven); the AI review gate for sent documents was covered in earlier sections and is re-verified here only as an output-control.

## Findings register

| ID | Severity | Finding | Affected area | Status | Exploitability | Impact |
|---|---|---|---|---|---|---|
| AI-01 | Medium | Privacy mode did not cover the two vision endpoints — floor-plan detection and receipt OCR sent tenant images to the external provider even with `aiPrivacyMode` on | `detect` route, `src/server/receipts.ts` (`processReceiptOcr`) | **Fixed** | Any tenant that enabled privacy mode (an explicit data-protection promise) and then ran detection/OCR | Customer floor-plan images and receipt scans egressed to a third-party provider contrary to the setting — confidentiality failure of the primary privacy control |
| AI-02 | Medium | No per-tenant daily budget on billable AI calls; AI rate-limit rejects did not feed the behavioural guard; vision endpoints had no `guardCheck` | `/api/ai`, detect route, receipt process route, `src/server/ai/service.ts`, `src/lib/env.ts` | **Fixed** | Any authenticated org member; scripted loops that stay inside the per-minute limits | Runaway provider costs with no escalation beyond fixed per-minute counters (§15 "runaway token/API costs", "missing per-tenant quotas") |
| AI-03 | Low | Billable vision calls were invisible on `AiGeneration` — only text actions were recorded; receipt OCR had no enum type at all | detect route, `processReceiptOcr`, `prisma/schema.prisma` + migration | **Fixed** | n/a (observability gap) | Cost/audit trail incomplete: spend on vision calls unreconcilable per tenant |
| AI-04 | Low | `/api/ai` POST required a blanket `quotation:create` for every action — invoice-flavoured actions (chaser/invoice/receivables) were under-gated | `src/app/api/ai/route.ts`, `src/server/ai/service.ts` | **Fixed** | Only a role holding `quotation:create` but not `invoice:read` (no such role exists in current RBAC — owner/admin/member all hold both) | Invoice data (recipient, amounts, due dates) read through quotation permissions |
| AI-05 | Low | Prompts/responses retained indefinitely in `AiGeneration`; the retention-purge script also crashed on `server-only` import | `src/server/ai/service.ts`, `scripts/purge-retired-invoices.ts`, `package.json` | **Fixed** | n/a (retention/GDPR Art. 5(1)(e)) | Unbounded retention of business content (job descriptions, addresses, invoice data) in prompt/response payloads |
| AI-06 | Low | Receipt OCR money outputs were bounded only by `min(0)` — absurd model-supplied figures could flow into expense/CSV code | `src/server/ai/schemas.ts` (`aiReceiptOcrSchema`) | **Fixed** | Model output is untrusted by rule (§15); any hallucination or injected image content | Huge or nonsense amounts entering expense records/exports |
| AI-07 | Low | Floor-plan calibration and room geometry accepted `NaN`/`Infinity` (JSON `1e999`), unbounded strings and unbounded arrays | detect route (`detectSchema`), generate route (`roomSchema`) | **Fixed** | Any member with `floorPlan:update` | NaN/Infinity poisoning offline generator arithmetic; payload bloat into prompts/DB |
| AI-08 | Verified OK | System-prompt disclosure — checked, not exposed | `src/server/ai/service.ts`, `/api/ai` response shape | **Verified** | — | — |
| AI-09 | Documented | Retention of confidential business information by external providers (when a provider is configured and privacy mode is off) | Provider configuration | **Documented** (`docs/security.md` Known Limitations #6) | n/a | Subject to provider's own retention policy; privacy mode (AI-01, now enforced) is the opt-out |

---

### [Medium] Privacy mode did not stop the vision endpoints from egressing images (AI-01)

Status: **Resolved after fix** (2026-09-25). Applied: the detect route now reads `BusinessSettings.aiPrivacyMode` and fails closed with **409 before `updateFloorPlanStatus(..., "DETECTING")`** (`src/app/api/quotations/[id]/floor-plan/detect/route.ts:57-69`), so a privacy-mode plan is never flipped into a detecting state that can never complete. `processReceiptOcr` now returns a **local stub** (`"[Privacy mode is on — OCR disabled, manual review required.]"`) without importing/calling the vision OCR module (`src/server/receipts.ts:195-215`). Regression: both paths proven without any provider call — `tests/unit/ai-15-security.test.ts` (receipt) and `tests/unit/ai-15-routes.test.ts` (detect) → AI-01 blocks.

Risk:
`aiPrivacyMode` is the product's explicit promise that business data never leaves the machine. Text actions honoured it (the `/api/ai` route forced the offline generator), but the two endpoints that ship the most sensitive artefacts — a floor-plan image of a customer's property and a receipt scan (supplier, addresses, amounts) — checked only `isAiConfigured()` inside `runReceiptOcr`/`detectRoomsFromFloorPlan` and called the vision provider regardless of the setting.

Affected Area:
- `src/app/api/quotations/[id]/floor-plan/detect/route.ts:57-69` — privacy 409 before DETECTING
- `src/server/receipts.ts:195-215` — privacy stub before any vision import/call
- Pre-fix: no `aiPrivacyMode` read in either path (`git diff` confirms the checks are new)

Evidence:
- Post-fix source: `if (settings?.aiPrivacyMode) return jsonError("… Turn off privacy mode in Settings → Privacy first.", 409);` (detect:64-69).
- Post-fix source: `if (privacyMode || !isAiConfigured()) { const stub: OcrResult = privacyMode ? { rawText: "[Privacy mode is on — OCR disabled…" } : await processOcrInternal(...); … }` (receipts:206-215).
- Pre-fix source (`git diff`): neither file referenced `aiPrivacyMode` at all.
- Regression tests: detect + privacy on → **409, `detectRoomsFromFloorPlan` never called, status never flips**; receipt + privacy on → local stub, **vision module never imported**.

Attack Scenario:
Not an attack — a contractual breach by the application itself. A UK trades business enables privacy mode (client addresses and receipt images are exactly the data it was promised would stay local), then uploads a floor plan to price a job. Pre-fix, the image is base64'd to the configured OpenAI-compatible provider as a normal detection call. Any provider-side logging/retention of that image violates the tenant's stated control. Repeat for every receipt OCR run.

Impact:
Confidentiality: customer property imagery and financial documents egressing contrary to the primary privacy control — Medium per §29 (realistic conditions, meaningful data exposure, but requires the tenant to have enabled privacy mode *and* used a vision feature).

Reproduction / Test:
Live provider request: **Not Executed — Production Safety Restriction** (§0). Safe regression: `tests/unit/ai-15-routes.test.ts` → "409s before the floor plan is marked DETECTING and never calls vision"; `tests/unit/ai-15-security.test.ts` → "returns a local stub without importing/calling the vision OCR module".

Root Cause:
Privacy mode was implemented on the text-generation path only; the vision endpoints predate (or bypass) that check and keyed their "can we run?" decision solely off `isAiConfigured()`.

Recommended Fix (applied):
Fail closed at the route/service boundary *before* any state transition; receipt OCR gets a local stub (so the receipt still resolves) while detection gets an explanatory 409 (there is no offline detection to fall back to).

Regression Test / Verification: AI-01 blocks green; full suite 1685/131.

---

### [Medium] No daily AI budget and no guard on billable endpoints (AI-02)

Status: **Resolved after fix** (2026-09-25). Applied: `env.aiDailyLimit` (`AI_DAILY_LIMIT`, default 200, `src/lib/env.ts:48-53`, documented in `.env.example:58-61`) → `assertAiDailyQuota` (`src/server/ai/service.ts:309-336`) counts `AiGeneration` rows per business for the **UTC day**, counting only rows where `model != "offline-starter"` **or** `errorCode = "fallback_offline"` (offline/privacy runs are free), and on breach throws 429 **plus** writes an `ai.quota_exceeded` audit row. Wired into: `/api/ai` (route:137, skipped when `privacyMode || !isAiConfigured()`), detect (route:71-75, before DETECTING), `processReceiptOcr` (receipts:217-219, before PROCESSING). Guard wiring: `guardNote(..., "ai-spike")` on every AI rate-limit reject (`/api/ai`:71, detect:32, receipt:25) and `guardCheck` + `ai.guard_blocked` audit on detect (route:37-44) and receipt process (route:29-36) — the pre-existing `guardCheck` on `/api/ai` (route:77) was already there.

Risk:
Per-minute rate limits (30/min `/api/ai`, 5/min detect, 10/min OCR) are the only cost control. 30 requests/min × 60 × 24 ≈ 43k provider-backed generations a day per user, and nothing at all scoped the *tenant's* daily spend. Rejected bursts also never told the behavioural guard, so a sustained flood never escalated from 429s into a throttle/ban, and the vision endpoints — the most expensive calls — had no `guardCheck` at all.

Affected Area:
- `src/server/ai/service.ts:277-336` — `utcStartOfToday`, `aiDailyUsage`, `assertAiDailyQuota`
- `src/app/api/ai/route.ts:69-71,137` — guardNote on reject + quota
- `src/app/api/quotations/[id]/floor-plan/detect/route.ts:28-44,71-75` — guardNote/guardCheck/audit + quota
- `src/app/api/receipts/[id]/process/route.ts:22-36` + `src/server/receipts.ts:217-219`
- `src/lib/env.ts:48-53`, `.env.example:58-61`, `docs/security.md` (AI Cost Controls)

Evidence:
- Post-fix source: `if (used >= env.aiDailyLimit) { await writeAudit({ action: "ai.quota_exceeded", ... }); throw new ApiError(...429); }`.
- Where-clause source: `{ businessId, createdAt: { gte: start }, OR: [{ model: { not: OFFLINE_MODEL } }, { errorCode: "fallback_offline" }] }`.
- Regression tests: under-limit passes; at-limit → 429 + `ai.quota_exceeded` audit row; offline rows not counted; quota reject happens **before any provider call** and before DETECTING/PENDING state flips; rate-limit reject emits `ai-spike`; banned address → `guardCheck` 429 + `ai.guard_blocked`.

Attack Scenario:
A scripted loop (or a buggy client retrying a stuck button) hammers the detection endpoint at 5/min: pre-fix that is 7,200 vision calls/day on one tenant's bill with no ceiling and no escalation. Post-fix the daily budget stops it at `AI_DAILY_LIMIT` with an auditable 429, and repeated bursts feed `ai-spike` so the guard ladder (observe → throttle → ban) engages before the budget is even reached.

Impact:
Direct financial impact (provider spend) plus loss of the abuse-escalation path on the most expensive endpoints — Medium per §29 (§15 explicitly lists runaway costs and missing per-tenant quotas; attacker cost to try is nil).

Reproduction / Test:
Live spend: **Not Executed — Production Safety Restriction**. Safe regression: `tests/unit/ai-15-security.test.ts` → AI-02 block (4 tests); `tests/unit/ai-15-routes.test.ts` → AI-02 block (3 tests).

Root Cause:
Rate limiting answered "how fast?" but never "how much per day?", and the guard was only ever wired into the auth route — cost-abuse signals from AI routes were discarded at the `rateLimitHeaders` return.

Recommended Fix (applied):
Per-business UTC-day budget on every provider-backed path, checked *before* state transitions and provider calls; free paths (offline, privacy) never counted; rate-limit rejects feed `ai-spike`; vision routes get the full `guardCheck` treatment.

Regression Test / Verification: AI-02 blocks green; full suite 1685/131.

**Post-audit hardening (2026-11-24):** an additive per-user UTC-day cap was
introduced (`AI_USER_DAILY_LIMIT`, default 50). `assertAiDailyQuota` now checks
the business budget first, then the signed-in user's budget across all their
businesses, writing `ai.quota_exceeded` with `metadata.scope` of `business` or
`user`. No route changes were needed because all three provider-backed paths
already pass `userId` into the shared gate. AI-02 unit coverage is now 4 tests.

---

### [Low] Vision calls were invisible to the AI audit trail (AI-03)

Status: **Resolved after fix** (2026-09-25). Applied: `DETECT_FLOOR_PLAN` and `RECEIPT_OCR` added to `enum AiGenerationType` (`prisma/schema.prisma:101,103`) via migration `prisma/migrations/20260925141500_ai_receipt_ocr_type` (`ALTER TYPE … ADD VALUE IF NOT EXISTS 'RECEIPT_OCR'` — applied to Neon, `db:check-drift` clean, `prisma generate` run). `detectRoomsFromFloorPlan` now returns the `prompt` it sent (`src/server/ai/floor-plan.ts:115,163`); the detect route records **success** (route:85-95) and **provider failures** (route:123-134, only when `isAiConfigured()`) rows; `processReceiptOcr` records success (receipts:232-240) and `MODEL_ERROR`/`ocr_failed` (receipts:252-260), with a descriptor prompt (`{"kind":"receipt-ocr","receiptId}`) — never image bytes.

Risk:
`AiGeneration` is the cost/audit ledger §15 and the quota (AI-02) depend on. Text actions recorded every call; the two most expensive call types (vision) recorded nothing — spend reconciliation per tenant was impossible, and AI-02's quota could only ever have counted text traffic.

Affected Area: detect route (2 call sites), `processReceiptOcr` (2 call sites), schema enum + migration, `floor-plan.ts` return shape.

Evidence: post-fix record calls with `type: "DETECT_FLOOR_PLAN"` / `"RECEIPT_OCR"`; failure rows guarded by `isAiConfigured()` so the offline path never bills itself; regression tests assert success **and** failure rows land.

Attack Scenario: n/a (observability gap). A tenant's vision spend could grow silently with no per-row trace tying model/prompt/status back to a user.

Impact: audit/cost-trail completeness — Low per §29.

Reproduction / Test: `tests/unit/ai-15-security.test.ts` → "records provider OCR attempts on AiGeneration (success + failure)".

Root Cause: `recordAiGeneration` was called from the text-action route only; vision code paths were written before/without the ledger.

Recommended Fix (applied): record both outcomes at each vision call site; prompt field carries a bounded descriptor (receipts) or the real prompt (detect, sliced to 200k).

Regression Test / Verification: green; full suite 1685/131.

---

### [Low] Blanket `quotation:create` under-gated invoice-flavoured AI actions (AI-04)

Status: **Resolved after fix** (2026-09-25). Applied: `aiPermissionForAction` (`src/server/ai/service.ts:46-69`) maps `draftChaser`/`draftInvoice`/`summarizeReceivables` → `invoice:read`, everything else → `quotation:create`; `/api/ai` POST now authorises **after** body parse with the mapped permission (route:91-96); GET stays `quotation:read` (route:44).

Risk:
Pre-fix every action ran under `authorizeOrg(orgCtx, "quotation:create")` (`git diff`), so a principal holding quotation permissions could draft payment chasers (recipient, amounts, due dates, invoice context) and receivables summaries without holding `invoice:read`. Current RBAC (owner/admin/member — `src/server/rbac.ts`) grants member both permissions, so there is no live privilege gap today; the mapping is the least-privilege fix for the role set that §6/§14 can evolve into.

Affected Area: `src/server/ai/service.ts:46-69` (map), `src/app/api/ai/route.ts:91-96` (authorisation point).

Evidence:
- Post-fix source: `authorizeOrg(orgCtx, aiPermissionForAction(action));`.
- Regression tests: invoice actions → `invoice:read` enforced; quotation actions → `quotation:create` enforced; **"locks out no existing role"** — every mapped permission is held by owner, admin *and* member via the real `can()` matrix.

Attack Scenario:
Future role with `quotation:create` but no `invoice:read` (e.g. a quotation-only assistant role) could pre-fix exfiltrate invoice context through chaser drafts — an authorisation bypass driven by which permission the *route* checked rather than which data the *action* read. §15: "model-generated actions without sufficient authorisation".

Impact: least-privilege gap with no exploit against today's roles — Low per §29 (theoretical under current RBAC; §31).

Reproduction / Test: `tests/unit/ai-15-security.test.ts` → AI-04 block (2 tests); `tests/unit/ai-15-routes.test.ts` → AI-04 block (2 tests).

Root Cause: one blanket permission for a route whose actions read two different data domains.

Recommended Fix (applied): explicit per-action permission map (also serves as §15's permission matrix — see "Agent/tool permission matrix" below).

Regression Test / Verification: green; full suite 1685/131.

---

### [Low] AI prompts/responses retained forever (AI-05)

Status: **Resolved after fix** (2026-09-25). Applied: `purgeAiGenerationPrompts(olderThanDays = 365, { dryRun })` (`src/server/ai/service.ts:338-356`) blanks `prompt`, `rawResponse`, `validated` on rows past the cutoff (keeping type/status/model/counts — the cost-reporting columns), idempotent via `prompt: { not: "" }`. Wired into the existing GDPR retention sweep: `scripts/purge-retired-invoices.ts:74-91` (counts in dry-run, applies in real run), invoked by `npm run db:purge-retired`. The script's pre-existing crash was also fixed: `package.json:21` now runs `tsx --conditions=react-server …` (server-only import previously threw before `main()`); dry-run verified end-to-end this pass.

Risk:
`AiGeneration.prompt` holds the full context sent to the provider — job titles/descriptions, site addresses, invoice line data (bounded: strings truncated to 4,000 chars, whole prompt JSON sliced to 200k — `truncateInputValue`, route:162-172). Rows were never pruned, so confidential business content accumulated indefinitely with no retention limit, unlike invoices (6y) and rejected quotes (12m) which the purge already handles.

Affected Area: `src/server/ai/service.ts:338-356`, `scripts/purge-retired-invoices.ts:74-91`, `package.json:21`.

Evidence: post-fix source `data: { prompt: "", rawResponse: null, validated: null }` with `where: { createdAt: { lt: cutoff }, prompt: { not: "" } }`; dry-run prints `Found … AI generation row(s) past 12 months with stored prompt/response content.`; regression tests prove dry-run writes nothing and apply blanks payloads while keeping audit columns.

Attack Scenario: n/a (retention/compliance). Subpoena/DSAR/enumeration of the AI ledger exposes years of client-site detail that no longer serves any purpose.

Impact: storage-limitation violation for AI payloads — Low per §29 (rows are tenant-scoped and never returned by any API; the exposure surface is DB-level retention).

Reproduction / Test: `tests/unit/ai-15-security.test.ts` → AI-05 block (2 tests); `npm run db:purge-retired -- --dry-run` executed successfully (also proves the `server-only` fix).

Root Cause: the purge script predates `AiGeneration` payload columns and only knew about invoices/quotes; no owner for AI retention.

Recommended Fix (applied): 365-day blanking folded into the existing retention sweep (same dry-run-first discipline), row kept forever for cost/audit.

Regression Test / Verification: green; full suite 1685/131.

---

### [Low] Model-supplied OCR amounts were unbounded (AI-06)

Status: **Resolved after fix** (2026-09-25). Applied: `aiReceiptOcrSchema` (`src/server/ai/schemas.ts:183-199`) now bounds `totalPence`/`vatPence`/`amountPence` to `.int().min(0).max(100_000_000)` (£1m ceiling) — enforced at `safeParse` in `src/server/ai/receipt-ocr.ts:119` before anything is stored.

Risk:
§15's rule: model output is untrusted input. Pre-fix the only constraints were integer ≥ 0 — a hallucinated or image-injected figure of `10^15` pence would parse cleanly and flow into expense records and CSV exports. Zod already rejected non-integers/negatives; the missing bound was magnitude.

Affected Area: `src/server/ai/schemas.ts:183-199`; consumer `src/server/ai/receipt-ocr.ts:119`.

Evidence: post-fix `totalPence: z.number().int().min(0).max(100_000_000).nullish()` (same on `vatPence`, `amountPence`); regression tests reject `1e18`-class and negative figures, still accept realistic extractions.

Attack Scenario: a receipt image whose printed total is tampered/ambiguous (or a provider-side prompt-injection via image content) steers the extraction to an absurd amount; downstream expense totals/exports inherit it without ever having been "wrong" per the old schema.

Impact: data-integrity of AI-extracted financial values — Low per §29 (values land in expenses, not invoices; owner reviews receipts).

Reproduction / Test: `tests/unit/ai-15-security.test.ts` → AI-06 block (2 tests).

Root Cause: schema written to the happy path (non-negative integer) without a magnitude ceiling — the classic "untrusted output" gap §15 calls out.

Recommended Fix (applied): explicit upper bounds at the validation boundary.

Regression Test / Verification: green; full suite 1685/131.

---

### [Low] Floor-plan inputs accepted NaN/Infinity and unbounded payloads (AI-07)

Status: **Resolved after fix** (2026-09-25). Applied: detect `detectSchema` — `calibrationScalePxPerM: z.number().finite().min(0).max(100_000)`, `calibrationNote: z.string().max(500)` (detect route:15-18); generate `roomSchema` — every numeric field `.finite()` with realistic ranges (`confidence` 0–1, counts integers ≤ 10,000), strings capped (`name` 120, `notes` 2,000, `floorTag` 40), `rooms ≤ 200`, `trades ≤ 20 × 40` chars (generate route:15-40).

Risk:
Both routes parse client JSON. `z.number()` accepts `NaN`/`Infinity` — and JSON `1e999` parses to `Infinity` — so a member (or a compromised session) could push non-finite geometry straight into the offline generator's arithmetic (area/perimeter maths → `NaN` totals) and unbounded strings/arrays into prompt/DB paths.

Affected Area: `detect/route.ts:15-18`, `generate/route.ts:14-40`.

Evidence: post-fix `z.number().finite().min(0).max(1_000_000)` etc.; regression tests: `1e999` calibration scale → 422, over-long note → 422, `NaN`-poisoning room geometry → 422, realistic payload still 200.

Attack Scenario: craft a generate request with `"areaM2": 1e999` (or `NaN` via a non-JSON client) — pre-fix it validates, the generator maths emits `NaN`/`Infinity` totals that then need owner review to notice; a 10 MB `notes` string or 100k-room array bloats the request and any downstream storage.

Impact: integrity/availability of generation maths and request hygiene — Low per §29 (authenticated, floorPlan-gated, output still owner-reviewed).

Reproduction / Test: `tests/unit/ai-15-routes.test.ts` → AI-07 block (4 tests).

Root Cause: schemas mirrored the happy-path types (`z.number()`, unbounded `z.string()`) rather than the domain's real ranges.

Recommended Fix (applied): finite + ranged + length-bounded schemas at both entry points.

Regression Test / Verification: green; full suite 1685/131.

---

### [Verified] System prompt is never disclosed (AI-08)

Status: **Verified OK** (no finding). The system prompts live server-side only: `SYSTEM_PROMPT` (`src/server/ai/service.ts:87`) is used solely as message content at `:159`; `DETECTION_SYSTEM_PROMPT` (`src/server/ai/floor-plan.ts:70`) likewise at `:132`. `/api/ai` POST returns `jsonOk({ output, action, model, configured })` (route:200) — no `prompt`, no `raw`, no system prompt; detect returns `{ rooms, model, status }` (detect:115-119); no API route references `SYSTEM_PROMPT` (grep of `src/app/api` = 0 hits). Errors are redacted (`redactProviderText` masks the provider `baseUrl`, `provider.ts:51-52,146,237`), so even failure messages don't leak configuration.

---

### [Documented] Provider retention of prompts (AI-09)

Status: **Documented** (not code-fixable here). When a provider is configured and privacy mode is off, prompts (job context, addresses, invoice data) and images are processed under the external provider's retention policy. Controls in place: privacy mode now genuinely opts out (AI-01), prompts are bounded (`truncateInputValue`, 200k slices) and purged after 365 days (AI-05), no secrets/system instructions travel in user content. Recorded as **Known Limitation #6** in `docs/security.md`. Selecting/auditing a provider's data-retention terms is an operational task outside the codebase (§31: residual, accepted).

---

## Agent / tool permission matrix (§15 closing rule)

§15 asks for a matrix where AI agents can call tools. **This application's AI has no tools**: `chatCompletion` sends only `messages` + `response_format: "json_object"` (`src/server/ai/provider.ts:112`) — no `tools`/`function_call` field anywhere, the AI never executes anything, and every action returns *validated content only* (`/api/ai` route: "Returns validated output only; nothing is written here"). AI-generated items stay **unconfirmed (zero-valued) until the owner reviews them**, and sends are blocked while `aiWarningsJson` is set (server-side gates: `src/server/email-senders.ts:327,425`, `src/server/shares-core.ts:51-67`, `src/server/invoices-helpers.ts:516-519`).

The equivalent matrix is therefore **action → required permission → what it may read** (all reads are tenant-scoped; writes: none):

| AI action | Permission | Reads | Writes |
|---|---|---|---|
| `generateQuote`, `suggestLineItems`, `improveDescription`, `draftScope`, `draftSchedule`, `draftMethodStatement`, `draftRiskAssessment`, `draftSpec` | `quotation:create` | Brief + the one quotation (`getQuoteForOwner`) | Nothing (AI-04 map, `service.ts:46-69`) |
| `draftInvoice`, `draftChaser`, `summarizeReceivables` | `invoice:read` | Invoice/receivables context (tenant-scoped) | Nothing |
| Floor-plan detection | `floorPlan:update` + privacy off + quota + guard | One floor plan's image | Detected rooms (validated) |
| Floor-plan generation | `floorPlan:update` | Client-supplied room geometry | Trade line-item suggestions (offline, unconfirmed) |
| Receipt OCR | `invoice:update` + privacy/quota/guard | One receipt's image | OCR fields (validated, owner-reviewed) |

## Verified OK (no finding)

The following §15 items were audited and hold — listed so checklist verdicts are evidence-backed rather than assumed:

- **No tool/function calling:** request body is `messages` + `response_format` only (`provider.ts:112`); no tools, no code execution, no agent loop — the entire §15 "tool abuse / unsafe tool execution / code execution" family is structurally absent.
- **SSRF / arbitrary URL fetching:** the only outbound URL is the provider `baseUrl`, which comes from env config (`env.aiBaseUrl`, `AI_PROVIDERS`), never from request or model output; AI never fetches user/model-supplied URLs (contrast: import OAuth flows do, but those are outside AI scope).
- **Fixed system prompts:** user/instruction/image content is always the *user* message (`service.ts:159-160`, `floor-plan.ts:132-136`, `receipt-ocr.ts` user prompt); no untrusted content is concatenated into system instructions (§15 "untrusted document content influencing system instructions").
- **Output validation:** every path `safeParse`s against a strict schema — `AI_SCHEMAS` (`service.ts:154,168`), `detectionResultSchema` (`floor-plan.ts:148`, 1–50 rooms), `aiReceiptOcrSchema` (`receipt-ocr.ts:119`, now magnitude-bounded — AI-06). Invalid output raises `AiValidationError` → offline fallback or error, never stored as-is.
- **Cross-user / cross-tenant isolation:** document context loaded via `getQuoteForOwner`/`getInvoiceForOwner` (owner+tenant scoped, route:111,135); single-flight registry keyed `user:action:document` (route:99); `tests/integration/isolation.test.ts` covers the data layer (not re-proven).
- **No AI-generated SQL:** all persistence is parameterised Prisma; AI never sees or writes query strings.
- **No AI-generated HTML rendering:** components render AI content as text via React — zero `dangerouslySetInnerHTML` hits in `src/components/quote/*` or `AiReviewBanner` (grep = 0); CSP (§ proxy) applies as normal.
- **Review gate blocks unsafe sends:** `aiWarningsJson` checked server-side before email/share/portal exposure (files above) — model output cannot be sent to customers without owner sign-off.
- **Bounded prompt logging:** `truncateInputValue` caps strings at 4,000 chars (arrays 100), prompt JSON sliced to 200k (`route:162-172,184`); `AiGeneration.prompt` marked "diagnostic, not a data store"; provider `baseUrl` redacted from errors and logs; 365-day purge (AI-05).
- **Offline fallback can't fake spend:** `OFFLINE_MODEL = "offline-starter"` rows are excluded from the quota and provider failures fall back to deterministic generation (`route:203-216`), so availability is preserved without bypassing cost controls.
- **Secrets:** API keys are server-only env; no key material in `AiGeneration`, audit rows, or client responses.

## §15 checklist coverage

| §15 item | Verdict | Where |
|---|---|---|
| Prompt injection | ✅ (bounded) | Direct instructions are the intended input; no tools to steer, strict JSON output, owner review before anything leaves the app |
| Indirect prompt injection | ✅ | Uploaded images/text can only affect *validated output* (`safeParse`), never instructions or actions; unconfirmed-items rule caps impact |
| Malicious user instructions | ✅ | Same as above — schema-bounded, permission-gated (AI-04), rate/quota-gated (AI-02) |
| Untrusted document content influencing system instructions | ✅ | System prompts fixed and separate (verified above) |
| Cross-user prompt/data leakage | ✅ | Owner-scoped document loads + per-user single-flight key; isolation suite green |
| Cross-tenant context leakage | ✅ | All AI reads tenant-scoped (`findFirst({ id, businessId })` convention); isolation suite |
| System-prompt disclosure | ✅ | AI-08 verified — never in any response; errors redacted |
| Tool/function-calling abuse | N/A → ✅ | No tool calling exists (request body evidence) |
| Excessive agent permissions | ✅ | AI-04 fixed — action→permission map; AI has zero write permission |
| Unsafe tool execution | N/A → ✅ | No tools, no execution |
| SSRF through AI tools | ✅ | Provider base URL env-configured only; no user/model-controlled fetches |
| Arbitrary URL fetching | ✅ | None on AI paths |
| Code execution risks | ✅ | None — JSON in, validated JSON out |
| Data exfiltration through model outputs | ✅ | Tenant-scoped context only; no secrets in prompts; outputs validated + review-gated; provider-side exposure tracked as AI-09 |
| Model-generated actions without sufficient authorisation | ✅ | AI-04 map; AI produces content, actions happen only via normal authorised routes |
| Insecure AI-generated SQL or queries | ✅ | No AI-generated SQL (Prisma only) |
| Insecure AI-generated HTML or code | ✅ | Rendered as text, no `dangerouslySetInnerHTML` (grep 0) |
| Output validation failures | ✅ | `safeParse` on every path + AI-06 bounds + AI-07 bounds |
| Runaway token/API costs | ✅ | AI-02 daily budget + per-minute limits + free offline fallback |
| Abuse of expensive AI endpoints | ✅ | AI-02 — detect 5/min, OCR 10/min, `ai-spike` guard signal, `guardCheck` on vision routes |
| Missing per-user/tenant quotas | ✅ | AI-02 — per-business UTC-day `AI_DAILY_LIMIT` (default 200) |
| Logging of sensitive prompts/responses | ✅ | Bounded logs (redaction, truncation); prompts purged at 365d (AI-05); no prompt in API responses |
| Provider retention of confidential information | ⚠️ Documented | AI-09 → `docs/security.md` Known Limitations #6; privacy mode (AI-01) is the enforced opt-out |
| *Treat model output as untrusted* | ✅ | Schemas everywhere (AI-06/07 close the gaps found); review gate before sends |

## Security test results

- **Tests executed:** focused (`ai-15-security` 12, `ai-15-routes` 14) then full suite. All provider/network paths mocked — no live LLM requests (§0).
- **Passed:** 1685/1685 across 131 files (baseline 1659/129; **+26 net new tests across 2 new files**).
- **Failed:** 0 (final run).
- **Blocked / Not Executed — Production Safety Restriction:** live provider calls to validate privacy-mode egress or quota behaviour against a real LLM (§0); no production probing performed.
- **Gates:** `npm run lint` ✅ · `npm run typecheck` ✅ · `npm run test` ✅ (1685/131).
- **DB/schema:** migration `20260925141500_ai_receipt_ocr_type` applied to Neon, `prisma generate` run, `npm run db:check-drift` clean.
- **Tools:** vitest 4.1.11, tsc, eslint — static analysis + unit tests only (no live pentest claimed, §35).

## Residual risks (accepted / deferred)

1. **AI-09 — provider retention stands while privacy mode is off.** Prompt content is processed under the configured provider's policy; the app-side controls (bounded prompts, 365-day purge, no system prompt/secrets) reduce the payload but can't change the provider's terms. Privacy mode is the opt-out, now actually enforced (AI-01).
2. **Quota is per business, not per user.** A single member can consume the whole day's `AI_DAILY_LIMIT` for the tenant. Deliberate — the cost lands on the business either way — but a per-user sub-limit would need product sign-off.
3. **AI-04 vs today's RBAC is prophylactic.** All three roles hold both mapped permissions, so no live bypass existed; the mapping matters the moment roles diverge. Regression test "locks out no existing role" guards the invariant.
4. **Prompt injection is bounded, not eliminated.** With no tools and schema-validated output the blast radius is content the owner must review anyway; a future tool-calling feature would require re-running this section with a real tool-permission matrix.
5. **In-memory rate-limit/guard state** (single-instance) — same accepted boundary as the rest of the app (SECURITY.md); quota counting is DB-backed and therefore scale-safe.
6. **Detect under privacy mode returns 409 rather than an offline result** — there is no keyless detection fallback, so privacy-mode tenants cannot use auto-detection (UX limitation, fail-closed by design).
7. **Dry-run purge counts rows past the cutoff; apply counts rows with a non-empty prompt** — the two numbers can differ after a purge has already run (cosmetic, not security).

## Production readiness — §15 items

| Control | Verdict |
|---|---|
| Privacy mode actually prevents external egress | **Verified** (AI-01, unit-level; live provider Not Executed — Production Safety Restriction) |
| Per-tenant AI cost ceiling + abuse escalation | **Verified** (AI-02 — quota, `ai-spike`, `guardCheck`, audited 429s) |
| AI audit trail complete (all billable calls recorded) | **Verified** (AI-03 — text + detect + OCR, success + failure) |
| Action-level authorisation (least privilege) | **Verified** (AI-04 map + no-role-lockout test) |
| Prompt/response retention limited | **Verified** (AI-05 — 365d purge wired into `db:purge-retired`) |
| Model output validated & bounded | **Verified** (AI-06/07 + existing `safeParse` on every path) |
| System prompt / secrets not client-exposed | **Verified** (AI-08 + redacted errors) |
| No unsafe tool calling / code execution / AI SQL | **Verified** (structurally absent — evidence above) |
| Review gate before customer-facing sends | **Verified** (server-side `aiWarningsJson` checks) |
| Provider retention terms | **Documented, not verified** (AI-09 — operational review required per provider) |
| Live end-to-end provider run | **Not verified** — Production Safety Restriction (§0) |
