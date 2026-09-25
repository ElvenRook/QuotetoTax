# Section 14 — Payments, Billing and Financial Workflow (QuotetoTax)

> Per `docs/Master Security Audit.md` **§14 "Payments, Billing and Financial Workflow"** (lines 565–588), findings format §30, severity §29, false-positive control §29/§31. Method: full inventory sweep of every financial surface — payment initiation (`/api/invoices/[id]/pay` portal checkout, `createCheckoutSession`), Stripe Connect webhook processing (`/api/stripe/webhook` → `handleCheckoutCompleted` / `handleAsyncPaymentSucceeded` / `handlePaymentIntentSucceeded` / `handleChargeRefunded` / `charge.dispute.*`), manual payment lifecycle (`recordInvoicePayment`, `deleteInvoicePayment`, `bouncePayment`, `clearPayment`), credit-note allocation, refunds, revision/status transitions (`updateInvoice`, `setInvoiceStatus`), reminders/interest sweep, entitlement checks (RBAC), and the pay/payments/bounce/clear/status/interest/credit-note/portal/v1 route surface — static analysis plus unit-level regression tests. Execution safety gate §0 observed: **no production HTTP requests, no config or secret changes, no secret values printed** — live refund/dispute simulations against real Stripe objects marked *Not Executed — Production Safety Restriction*. Collected 2026-09-25 (working tree, after §13). Suite baseline at collection **1633/128 green**; final **1659/129 green** (lint ✅, typecheck ✅). **Fixes implemented in this pass: PAY-01…PAY-08.**

Covers §14's checklist: payment initiation, checkout/session creation, subscription state, invoice state, refunds, cancellations, entitlement checks, plan/role mapping, webhook processing, price IDs, server-side price verification, currency handling, rounding, duplicate payment handling, tampering with amounts, unauthorised access to financial records — with §14's closing rules *sensitive payment decisions must not be based solely on client-supplied values* and *never expose payment-provider secret keys to the client*. Builds on §13 (**WH-…**, webhook delivery/idempotency — not re-proven) and cross-references §6/§12 (share-token exposure), §16/§17 (recurring invoices) for deferred items.

## Findings register

| ID | Severity | Finding | Affected area | Status | Exploitability | Impact |
|---|---|---|---|---|---|---|
| PAY-01 | Medium | Webhook payment recording had no payable-state guard — a late/duplicate payment event could flip a VOID (or DRAFT) invoice to PARTIAL/PAID; partial payment on OVERDUE regressed to PARTIAL, un-chasing reminders | `src/server/stripe/payments.ts` (`recalculateInvoiceStatus`) | **Fixed** | Not attacker-triggered directly; realistic via Stripe async payments, redeliveries, or operator void-then-pay races | Voided/draft invoices resurrected in financial records; OVERDUE invoices lose overdue state and stop reminder sweeps |
| PAY-02 | Medium | Stripe payment path trusted the reported charge amount wholesale — no server-side amount validation; overpayments/duplicate sessions silently over-credited with no trace | `src/server/stripe/payments.ts` (`recordStripePayment`) | **Fixed** | Requires concurrent payment paths (second checkout session while outstanding shrank, session-amount tampering via stale UI); manual path already 400s | Ledger divergence (paid > invoiced) invisible to reconciliation; non-positive/fractional amounts could enter the ledger |
| PAY-03 | Medium | Refunds only appended a free-text note — refunded money kept counting as paid; invoices stayed PAID after full refund | `src/server/stripe/webhooks.ts` (`handleChargeRefunded`) | **Fixed** | Any real refund on the platform account triggers it; not attacker-driven | Paid totals overstated after refunds; credit position wrong; no ledger representation of money going back out |
| PAY-04 | Low | Currency never verified across the payment path — checkout hard-coded `gbp`, webhook recorded without a currency match check | `src/server/stripe/checkout.ts`, `src/server/stripe/webhooks.ts`, `/api/invoices/[id]/pay` | **Fixed** | Theoretical today (validators/schema are GBP-only, checkout always `gbp`); becomes real the moment multi-currency lands | A mis-denominated credit reinterprets the amount in the wrong currency (silent 100×-class error on GBP/EUR-style pairs) |
| PAY-05 | Low | Stripe-recorded payments skipped the post-payment workflow the manual path runs — reminders not cancelled on PAID, no `invoice.paid` outbound event | `src/server/stripe/payments.ts` | **Fixed** | Not attacker-triggered; chronic onboarding/gap | Paid invoices keep chasing reminders; downstream integrations never learn about payment |
| PAY-06 | Low | `bouncePayment`/`clearPayment` had no server-side row-type guard — credit-note allocations (and now refund rows) could be bounced via direct API call, silently removing their negative amount from the paid total | `src/server/invoices-payments.ts:196,235` | **Fixed** | Any org member with `invoice:update` (UI hides the buttons; API did not) | Credit-note/refund adjustments silently dropped from `sumPayments` → invoice flips back to unpaid |
| PAY-07 | Low | Dispute events were only console-logged — no durable in-app trace of the affected payment | `src/server/stripe/webhooks.ts` (`handleDisputeCreated/Closed`) | **Fixed** (annotation) / residual documented | Any real dispute; not attacker-driven | Operators discover disputes only via Stripe dashboard; audit trail gap in-app |
| PAY-08 | Low | Invoice revision flipped PARTIAL→PAID when the revised total dropped below what was paid, but not OVERDUE — covered OVERDUE invoices kept chasing reminders | `src/server/invoices.ts:614` | **Fixed** | Operator action (revise), chronic correctness gap | Reminder emails for settled debt; false outstanding balance |

---

### [Medium] Late/duplicate payment events could resurrect terminal invoices (PAY-01)

Status: **Resolved after fix** (2026-09-25). Applied: `recalculateInvoiceStatus` (`src/server/stripe/payments.ts:263-293`) now early-returns for `VOID`/`DRAFT` (`:275-281`) — the payment row is still written (the money is real) but the status is never transitioned; the manual path already rejects those states with 409 (`src/server/invoices-payments.ts:47-50`). The recalculation now reuses the same `computePaymentStatus` helper as the manual path (`src/server/invoices-helpers.ts:27-47`), which preserves OVERDUE on partial payment (previously a bespoke `paid >= grand ? PAID : PARTIAL` branch regressed OVERDUE → PARTIAL). Regression: `tests/unit/stripe-financial-workflow.test.ts` → PAY-01 block.

Risk:
Webhook payment recording updated invoice status unconditionally: any payment event landing after an operator voided (or while an invoice was still DRAFT) flipped the invoice to PARTIAL/PAID. Separately, a partial payment on an OVERDUE invoice was recomputed as PARTIAL, which silently removes the overdue state that `sweepOverdue`/reminder sends key off (`src/server/reminders.ts:60` requires OVERDUE).

Affected Area:
- `src/server/stripe/payments.ts:263-293` — `recalculateInvoiceStatus` (guard + shared helper)
- `src/server/stripe/payments.ts:126-134` — warn log when money lands on a non-payable invoice
- Callers: `recordStripePayment` (`:152`), `recordStripeRefund` (`:243`)

Evidence:
- Post-fix source: `if (inv.status === "VOID" || inv.status === "DRAFT") return { status: inv.status, changed: false };` before any update.
- Post-fix source: `const { status, paidAt } = computePaymentStatus(grand, paid, inv.paidAt, inv.dueAt);` — the same helper the manual path uses.
- Regression tests: VOID invoice + full payment → `status: "VOID"`, `invoice.update` **not** called, payment row **created**; DRAFT likewise; OVERDUE + partial → `status: "OVERDUE"` (not PARTIAL).

Attack Scenario:
Not a hostile trigger but a realistic operational one: customer pays by bank transfer (recorded manually) *and* a stale checkout session completes 30 minutes later after the operator voided the invoice for reissue. Pre-fix the late webhook resurrected the voided invoice to PAID; the replacement invoice now exists alongside a "paid" voided one — reconciliation and any downstream sync see conflicting truth. The OVERDUE regression path needs no race at all: any partial Stripe payment on an overdue invoice dropped it out of the reminder sweep.

Impact:
Financial-state integrity: voided/draft documents entering paid totals; overdue invoices silently leaving collections — Medium per §29 (meaningful weakness, realistic conditions, moderate business impact; no direct data disclosure).

Reproduction / Test:
Live late-webhook against a voided invoice: **Not Executed — Production Safety Restriction**. Safe regression: `tests/unit/stripe-financial-workflow.test.ts` → "records the money on a VOID invoice but never un-voids it", "…DRAFT…", "keeps OVERDUE when a webhook records only a partial payment".

Root Cause:
The webhook path re-implemented status computation locally (`paid >= grand ? PAID : PARTIAL`) instead of reusing the audited helper, and treated every invoice state as payable because the *creation-time* route guards (outstanding cap etc.) don't re-run at webhook time.

Recommended Fix (applied):
Terminal-state guard + reuse `computePaymentStatus`; log a warn when money lands on a non-payable invoice so operators can reconcile.

Regression Test:
`tests/unit/stripe-financial-workflow.test.ts` — PAY-01 block (3 tests).

Verification:
`npx vitest run tests/unit/stripe-financial-workflow.test.ts` green; full suite 1659/129.

---

### [Medium] Stripe path trusted the charge amount without server-side validation (PAY-02)

Status: **Resolved after fix** (2026-09-25). Applied: `recordStripePayment` (`src/server/stripe/payments.ts:67-73`) rejects non-integer/non-positive amounts (`Invalid payment amount`) before any write; `:105-123` computes `outstanding = grand − sumPayments(existing)` and, when the charge exceeds it, **still records the money** (it already left the customer) but appends `Overpaid by £X (outstanding £Y at recording)` to the ledger notes and emits `stripe.payment_overpaid` at warn level. The manual path already hard-rejected overpayment with 400 (`src/server/invoices-payments.ts:53-62`); the Stripe path had no equivalent.

Risk:
The webhook credited whatever `amount_total`/`amount_received` reported with no positivity, integrality or outstanding-balance check. A duplicate checkout session completing after the balance shrank (second tab, async bank transfer already recorded manually, retried session) silently over-credited the invoice — the ledger shows paid > invoiced with zero trace of when or why. Non-positive/fractional amounts were theoretically injectable through any future caller of `recordStripePayment` (the function is exported).

Affected Area:
- `src/server/stripe/payments.ts:67-73` — amount validation
- `src/server/stripe/payments.ts:105-123` — outstanding computation + overpayment annotation
- Callers: all three webhook handlers (`webhooks.ts:166,213,275`)

Evidence:
- Post-fix source: `if (!Number.isInteger(amountPence) || amountPence <= 0) return { success: false, reason: "Invalid payment amount" };`
- Post-fix source: `notes += \` | Overpaid by ${pounds(amountPence - outstanding)} (outstanding ${pounds(outstanding)} at recording)\`;`
- Regression tests: `amountPence: 0` and `100.5` → failure, no row; £10 invoice with £9 paid + £5 charge → row created with `Overpaid by £4.00` in notes.

Attack Scenario:
Open the pay page, leave the session alive; pay the same invoice concurrently by bank transfer (manual entry, £9 of £10). The stale checkout session completes for the full £10 against a £1 balance → pre-fix: +£10 credited, invoice PAID, +£9 over-credit invisible. With two browser tabs you don't even need to be adversarial — this happens to real users. (Tampering with the session amount directly is not possible — `amount` is set server-side at session creation — but the *timing* gap is inherent to checkout.)

Impact:
Ledger divergence and false PAID state requiring manual reconciliation — Medium per §29 (realistic duplicate-payment handling gap exactly as §14 lists; impact moderate, no disclosure).

Reproduction / Test:
Live double-payment: **Not Executed — Production Safety Restriction**. Safe regression: `tests/unit/stripe-financial-workflow.test.ts` → PAY-02 block (3 tests).

Root Cause:
Asymmetric validation: the initiation route capped the amount at session-creation time and the manual path validated at write time, but the webhook write path — the one that *cannot* reject money — had no validation at all.

Recommended Fix (applied):
Validate shape (integer > 0); compute outstanding inside the transaction; record real money always, annotate the excess rather than clamping or dropping it (dropping would misstate the charge; clamping would hide it).

Regression Test:
`tests/unit/stripe-financial-workflow.test.ts` — PAY-02 block.

Verification:
Full suite 1659/129 green.

---

### [Medium] Refunds were cosmetic — money kept counting as paid (PAY-03)

Status: **Resolved after fix** (2026-09-25). Applied: new `recordStripeRefund` (`src/server/stripe/payments.ts:173-249`) writes a **negative ledger row** (`method: "refund"`, `reference: paymentIntentId`, `amountPence: −amountRefunded`, `recordedById` inherited from the original payment) inside a transaction, keeps the `Refunded: £X` marker annotation on the original row (marker-guarded), and recalculates invoice status so a fully-refunded invoice drops off PAID. `handleChargeRefunded` (`src/server/stripe/webhooks.ts:336-374`) now delegates to it instead of appending free text. Idempotency: the refund row is keyed by payment intent and **set to Stripe's cumulative `amount_refunded`** — re-deliveries converge, and a partial-then-full refund sequence converges to the final amount instead of double-applying. Regression: `tests/unit/stripe-webhook-idempotency.test.ts` → V3 block (4 tests).

Risk:
Pre-fix `handleChargeRefunded` did exactly one thing: append `Refunded: £X (…)` to the payment's free-text notes. `sumPayments` still counted the full original amount, so an invoice that was fully refunded still displayed PAID, still reported `paidPence = grand`, and credit positions were overstated by the refunded amount. The note itself was idempotent (marker guard) but purely informational.

Affected Area:
- `src/server/stripe/webhooks.ts:336-374` — handler → `recordStripeRefund`
- `src/server/stripe/payments.ts:173-249` — negative-row write, cumulative convergence, marker annotation, status recalc
- `src/server/invoices-helpers.ts:49-53` — `sumPayments` already sums negatives (same mechanism as credit-note allocations; **no filter change needed**)

Evidence:
- Post-fix source: `amountPence: BigInt(targetPence)` with `targetPence = −amountRefunded`, `method: "refund"`, `reference: paymentIntentId`.
- Convergence source: `if (existingRefund) { if (Number(existingRefund.amountPence) !== targetPence) update(…amountPence: BigInt(targetPence)) }`.
- Regression tests: creates `-5000n` refund row + annotates original; redelivery → no create, no update, no invoice update; partial `-2000n` then charge-level `-5000n` → row updated to `-5000n`; unknown PI → `handled:false`, no writes.

Attack Scenario:
Not attacker-driven — every real refund on the platform account. Business issues a £5,000 refund for a cancelled job; invoice still reads PAID £5,000, `paidPence` unchanged, month-end reconciliation overstates income by £5,000, and a subsequent credit-position decision (part-pay another invoice) uses a phantom balance.

Impact:
Material financial misstatement after ordinary refunds — Medium per §29 (§14's explicit *refunds* item; correctness of money totals; no exploitation required, which is why it is not High).

Reproduction / Test:
Live refund against a real charge: **Not Executed — Production Safety Restriction**. Safe regression: `tests/unit/stripe-webhook-idempotency.test.ts` → V3 block (4 tests); invalid-input guard in `tests/unit/stripe-financial-workflow.test.ts` → PAY-03 block.

Root Cause:
Refund handling was written as an audit *annotation* ("leave a note") rather than a ledger *movement* — the payment model had no concept of money leaving, even though credit-note allocations had already proven the negative-row pattern.

Recommended Fix (applied):
Negative row keyed by PI with Stripe's cumulative `amount_refunded` as the source of truth (at-least-once delivery safe by construction), status recalculation reusing the shared helper, marker annotation retained for humans.

Regression Test:
`tests/unit/stripe-webhook-idempotency.test.ts` — V3 block; `tests/unit/stripe-financial-workflow.test.ts` — PAY-03 block.

Verification:
Both files green; full suite 1659/129.

---

### [Low] Currency was never verified end-to-end (PAY-04)

Status: **Resolved after fix** (2026-09-25). Applied: `/api/invoices/[id]/pay/route.ts:117` now passes `currency: invoice.currency`; `createCheckoutSession` (`src/server/stripe/checkout.ts:56-63`) lowercases and validates `/^[a-z]{3}$/` before the charge and passes `currency: normalisedCurrency` to both `paymentIntentData` and `price_data` (`:80,118`); `recordStripePayment` (`payments.ts:75-90`) compares the webhook-reported currency against the invoice's, fail-closed (`Currency mismatch (payment usd, invoice gbp)`) — the payment is not recorded when they differ. Webhook call sites pass `session.currency ?? undefined` / `paymentIntent.currency` (`webhooks.ts:169,216,278`).

Risk:
The checkout session hard-coded `gbp` while the invoice carried its own `currency` field; the webhook recorded the amount without ever checking the charge's currency against the invoice's. Any future divergence (multi-currency support, a business settings change, a hand-built session) would credit e.g. USD cents into a GBP-denominated ledger — a silent ~1.3× (or 100×-style on JPY pairs) valuation error.

Affected Area:
- `src/app/api/invoices/[id]/pay/route.ts:117`
- `src/server/stripe/checkout.ts:56-63,80,118`
- `src/server/stripe/payments.ts:75-90`, `src/server/stripe/webhooks.ts:169,216,278`

Evidence:
- Post-fix source (quoted above); regression tests: `currency: "USD"` vs GBP invoice → `Currency mismatch`, no row; `"gbp"` vs `"GBP"` → success; `undefined` → unchecked (legacy events keep working).
- False-positive control (§31): current exposure verified as **theoretical** — `invoice.currency` is `String @default("GBP")` with a GBP-only validator enum, and no code path creates a non-GBP invoice today; severity kept Low accordingly.

Attack Scenario:
No present-day attacker path (nothing can create a non-GBP invoice). The realistic trigger is the next feature: enabling EUR invoices without threading currency through checkout would silently mis-credit every EUR payment.

Impact:
Future mis-denomination of recorded payments — Low per §29 (defence-in-depth; currently unreachable).

Reproduction / Test:
`tests/unit/stripe-financial-workflow.test.ts` → PAY-04 block (3 tests).

Root Cause:
Currency was treated as a checkout implementation detail (`"gbp"` literal) rather than an invoice property that must match at every hop.

Recommended Fix (applied):
Thread invoice currency initiation → charge → webhook; validate + compare fail-closed at the ledger write.

Regression Test:
`tests/unit/stripe-financial-workflow.test.ts` — PAY-04 block.

Verification:
Full suite 1659/129.

---

### [Low] Stripe payments skipped reminder cancellation and invoice.paid dispatch (PAY-05)

Status: **Resolved after fix** (2026-09-25). Applied: after the transaction commits, `recordStripePayment` (`payments.ts:157-168`) fires `cancelRemindersForInvoice(invoiceId)` (warn-logged catch) and `dispatchWebhookEvent(businessId, "invoice.paid", invoiceId)` (silent catch) **only** when `status === "PAID" && previousStatus !== "PAID"` — mirroring the manual path (`invoices-payments.ts:121-125`). Both are fire-and-forget: a downstream failure never fails webhook delivery (WH-01 retry semantics preserved). No receipt email is sent — Stripe's `receipt_email` already handles customer receipts.

Risk:
A paid-by-Stripe invoice kept its scheduled reminders (customer gets "due soon" emails after paying) and never emitted `invoice.paid` to any subscribed downstream system — divergence between the manual and Stripe paths for identical business outcomes.

Affected Area: `src/server/stripe/payments.ts:157-168`; consumers `src/server/reminders.ts:94`, `src/server/webhooks.ts` (outbound dispatch).

Evidence:
- Post-fix source (quoted above). Regression tests: SENT→PAID fires both with exact args; partial → neither; already-PAID → neither (no duplicate events from overpayment/redelivery).

Attack Scenario: n/a — gap, not exploit. Impact: reminder harassment of paying customers and silently missing integration events — Low per §29.

Reproduction / Test: `tests/unit/stripe-financial-workflow.test.ts` → PAY-05 block (3 tests).

Root Cause: the side effects were bolted onto the manual DAO only; the webhook path was written earlier and never re-synced.

Recommended Fix (applied): same trigger condition as the manual path, non-blocking.

Regression Test / Verification: PAY-05 block; full suite 1659/129.

---

### [Low] Bounce/clear had no server-side row-type guard (PAY-06)

Status: **Resolved after fix** (2026-09-25). Applied: `bouncePayment` (`invoices-payments.ts:196-200`) and `clearPayment` (`:235-238`) reject `method ∈ {credit-note, refund}` with 409 before any write. The UI only shows bounce/clear for cheque/card rows (`PaymentsPanel`), but the API accepted any `paymentId` belonging to the invoice.

Risk:
Credit-note allocations are negative rows inside `sumPayments`. Marking one `BOUNCED` excludes it from the sum (`invoices-helpers.ts:49-53` filters `status !== "BOUNCED"`), silently *increasing* the recorded paid total — an invoice can flip from part-paid/PAID back the other way, or an allocation can be neutralised without deleting it (audit-visible but semantically destroyed). The new refund rows (PAY-03) had the same exposure.

Affected Area: `src/server/invoices-payments.ts:194-201, 233-240`.

Evidence: post-fix source quoted; regression tests: 4×409 for credit-note/refund × bounce/clear with `invoicePayment.update` never called, plus positive control — a normal `card` payment still bounces to `BOUNCED`.

Attack Scenario: a member with `invoice:update` (no admin requirement for payment ops) PATCHes `/api/invoices/[id]/payments/[pid]/bounce` with a credit-note allocation id — the UI never offers this, the API obliged pre-fix.

Impact: financial-state tampering within the tenant — Low per §29 (authenticated, same-org, no privilege escalation; but §14 explicitly covers tampering with amounts / unauthorised financial-record manipulation).

Reproduction / Test: `tests/unit/stripe-financial-workflow.test.ts` → PAY-06 block (5 tests).

Root Cause: guards were copied from the "money-in cheque lifecycle" concept without stating the invariant *only money-in rows may change clearance status*.

Recommended Fix (applied): enforce the invariant server-side at both entry points.

Regression Test / Verification: PAY-06 block; full suite 1659/129.

---

### [Low] Dispute events left no durable trace (PAY-07)

Status: **Resolved after fix** (annotation only; financial reversal residual documented). Applied: `annotatePaymentNotes` (`webhooks.ts:378-393`) appends marker-guarded entries — `Dispute opened: <reason> £X (ts)` on `charge.dispute.created` (`:395-417`) and `Dispute closed: <outcome> (ts)` on `charge.dispute.closed` (`:420-443`) — to the payment row backing the payment intent; replays with the marker present are no-ops (`already`). Unknown PI → no writes.

Risk: pre-fix, disputes existed only as `console.warn`/`console.log` lines — evaporating with container logs. A lost dispute debits the connected account; nobody in-app would connect that debit to the invoice/payment.

Affected Area: `src/server/stripe/webhooks.ts:378-443`.

Evidence: regression tests — annotation written once, replay with marker → no update, close → `Dispute closed:` entry, orphan PI → silent no-op.

Attack Scenario: n/a (observability gap). Impact: delayed discovery of chargebacks — Low per §29.

Reproduction / Test: `tests/unit/stripe-financial-workflow.test.ts` → PAY-07 block (4 tests).

Root Cause: dispute handling was scaffolded as logging-only; no ledger/status concept for disputed funds.

Recommended Fix (applied): durable idempotent annotation. **Deferred:** automatic financial reversal of a *lost* dispute (creating the negative row from the dispute amount) — Stripe's dispute lifecycle (`pending → needs_response → won/lost`) and evidence deadlines make automatic reversal risky without a state machine; noted in residual risks.

Regression Test / Verification: PAY-07 block; full suite 1659/129.

---

### [Low] Revision flip missed the OVERDUE state (PAY-08)

Status: **Resolved after fix** (2026-09-25). Applied: `src/server/invoices.ts:614` — `if (revising && (inv.status === "PARTIAL" || inv.status === "OVERDUE"))` when `paid >= revised grand` → PAID (+`paidAt`). Previously only `PARTIAL` was checked.

Risk: revising an OVERDUE invoice's total down to/below the paid amount left it OVERDUE — outstanding balance shown as £0-ish yet status overdue, reminders continue for settled debt, statutory-interest UI keeps accruing a phantom claim.

Affected Area: `src/server/invoices.ts:612-624`.

Evidence: regression test `tests/unit/invoice-revision.test.ts` → "flips an OVERDUE invoice to PAID when a revision drops the total to or below what is paid" (sibling of the existing PARTIAL test, same fixture at £1,500 paid vs £1,080 revised).

Attack Scenario: n/a (operator-path correctness gap). Impact: collections harassment + wrong outstanding reporting — Low per §29.

Reproduction / Test: the sibling test above; pre-fix it failed (`status` stayed OVERDUE).

Root Cause: the flip enumerated states instead of asking "is this invoice's outstanding now zero?"

Recommended Fix (applied): include OVERDUE.

Regression Test / Verification: `npx vitest run tests/unit/invoice-revision.test.ts` green; full suite 1659/129.

---

## Verified OK (no finding)

The following §14-relevant controls were audited and hold — listed so the checklist verdicts are evidence-backed rather than assumed:

- **Authn/authz on every financial route:** org routes use `requireOrg` + `authorizeOrg` (member role lacks `invoice:update` — `src/server/rbac.ts`); portal routes use `requirePortalSession` and scope every query by `clientId + businessId`; API-key routes use `authenticateApiKey` + scopes. Sweep of all `payments|pay|bounce|clear|status|interest|credit-note|bank-details` routes found no unguarded writer.
- **Server-side amount at initiation:** `/api/invoices/[id]/pay` computes the amount from the invoice's outstanding balance server-side (portal cannot choose the amount); `invoicePatchSchema` exposes no money-total fields; `invoiceStatusSchema` is `["SENT","VOID"]` only.
- **Price/fee integrity:** no SaaS price-ID surface exists (platform is Stripe Connect collecting for tenant invoices — §14's subscription/price-ID/plan-mapping items are **not applicable**); `stripePlatformFeeBp` is absent from the `splitPatch` whitelist (`src/app/api/business/route.ts:140-167`); `application_fee_amount` in `createPaymentIntent` is a valid Stripe parameter (verified against installed `stripe` types — not a bug).
- **Tenant scoping of webhook state:** the route injects `metadata.businessId = resolvedBusinessId` *into the signed event* before dispatch (WH-02); every payment/refund write is `findFirst({ id, businessId })`-scoped inside `$transaction`.
- **Integer money end-to-end:** pence (`BigInt` at rest), bp for rates; `computePaymentStatus`/`sumPayments` shared by both paths (pre-fix divergence was PAY-01, now removed); no float arithmetic in any touched path.
- **Secrets:** `STRIPE_SECRET_KEY`/`STRIPE_WEBHOOK_SECRET` server-only (`src/lib/env.ts`); no `sk_`/`whsec_` literals in client bundles or logs; webhook fails closed when unset.
- **No refund-creation endpoint:** the platform can *record* refunds (Stripe-side initiated) but exposes no `refunds.create` API surface to tenant users — refund abuse would require platform Stripe account access.
- **Portal outstanding cap:** the pay route rejects amounts above outstanding (400) — PAY-02's webhook-side gap did not exist on initiation.
- **Duplicate/overcharge initiation controls:** session idempotency keys, PI dedup inside the recording transaction (`stripePaymentIntentId` unique), P2002-tolerant handlers (WH-01 evidence).

## §14 checklist coverage

| §14 item | Verdict | Where |
|---|---|---|
| Payment initiation | ✅ | `/api/invoices/[id]/pay` — authz + outstanding cap + server-computed amount (PAY-04 currency now threaded) |
| Checkout/session creation | ✅ | `createCheckoutSession` — server-side amount/currency, idempotency key, PI dedup |
| Subscription state | N/A | No subscription/plan surface exists (Connect platform, not SaaS billing) |
| Invoice state | ✅ | PAY-01 fixed — terminal states guarded; shared `computePaymentStatus` both paths; PAY-08 flip fixed |
| Refunds | ✅ | PAY-03 fixed — negative ledger row, cumulative/convergent, status recalc |
| Cancellations | ✅ | VOID path rejects payments/manual edits (409); reminders cancelled on PAID (PAY-05 fixed for Stripe path) |
| Entitlement checks | ✅ | `requireOrg`+`authorizeOrg` RBAC; portal session + clientId scoping; API-key scopes |
| Plan/role mapping | N/A | No plans/roles map to prices; RBAC roles are permission sets (§6) |
| Webhook processing | ✅ | §13 (WH-01/02) holds; this pass: payable-state, amount, currency, refund ledger, dispute trail |
| Price IDs | N/A | No price IDs — amounts computed from invoice lines |
| Server-side price verification | ✅ | Amount derived from DB invoice at initiation and re-verified (outstanding/amount/currency) at recording |
| Currency handling | ✅ | PAY-04 fixed — normalise + validate + fail-closed match |
| Rounding | ✅ | Integer pence throughout; `Math.round` only on session amount input; no float money |
| Duplicate payment handling | ✅ | PI unique dedup in-transaction + P2002; PAY-02 overpayment now annotated; initiation outstanding cap |
| Tampering with amounts | ✅ | Client cannot set amounts (server-derived); PAY-06 row-type guard closes allocation tampering; PAY-02 validates webhook amounts |
| Unauthorised access to financial records | ✅ | Route sweep clean; `findFirst({id, businessId})` convention; share-token exposure tracked in §6/§12 |
| *Sensitive decisions not client-supplied* | ✅ | Amount/currency/status all server-derived or verified server-side (evidence above) |
| *Never expose payment-provider secret keys* | ✅ | Server-only env; no client-side Stripe secret; publishable key only where needed |

## Security test results

- **Tests executed:** focused (`stripe-financial-workflow` 23, `stripe-webhook-idempotency` 7, `invoice-revision` 12, `stripe.test` 15) then full suite.
- **Passed:** 1659/1659 across 129 files (baseline 1633/128; +26 net new: 23 new PAY suite, +2 rewritten V3, +1 PAY-08 sibling).
- **Failed:** 0 (final run).
- **Blocked / Not Executed — Production Safety Restriction:** live Stripe refund/dispute/late-webhook simulations against real objects or production endpoints (§0); no production probing performed.
- **Not applicable:** subscription/price-ID tests (no such surface).
- **Gates:** `npm run lint` ✅ · `npm run typecheck` ✅ · `npm run test` ✅ (1659/129, 25.4s).
- **Tools:** vitest 4.1.11, tsc, eslint — static analysis + unit tests only (no live pentest claimed, §35).

## Residual risks (accepted / deferred)

1. **PAY-07 residual — lost-dispute financial reversal is manual.** Disputes are annotated, not ledgered; a lost dispute's debit must be reflected by an operator recording the adjustment (negative row / credit note). Automatic reversal deferred pending a dispute state machine (Stripe retries `charge.dispute.closed` and the cumulative-refund convergence pattern can be reused when built).
2. **Recurring-invoice duplicate generation race** (two sweeps generating the same period) — financial impact (double invoicing) but root cause lives in §16/§17 scope; cross-referenced, not re-proven here.
3. **Share-link financial exposure** (public `/s/[token]` DTO includes money fields) — capability-token design reviewed in §6/§12; not duplicated here.
4. **Overpayment is annotated, not auto-resolved.** Recording the real charge with an `Overpaid by` note leaves the excess on the invoice for an operator to refund/credit — by design (the money moved; only the operator decides the remedy).
5. **PAY-04 stays GBP-theoretical** until multi-currency ships; the fail-closed comparison is the guard for that day, but no live multi-currency path exists to test end-to-end (§31: classified Low on that basis).
6. **`session.currency == null` legacy events pass unchecked** (`?? undefined`) — fail-open only for events lacking the field; current Stripe sessions always carry it.

## Production readiness — §14 items

| Control | Verdict |
|---|---|
| Payment/billing state not trusted from client input alone | **Verified** (server-derived amounts, PAY-01/02/04/06 fixes) |
| Webhook-authenticated financial state changes | **Verified** (§13 evidence; not re-broken) |
| Refund/credit ledger correctness | **Verified** (PAY-03, unit-level; live refund Not Executed — Production Safety Restriction) |
| Financial-record authorisation / tenant isolation | **Verified** (route sweep + isolation suite green) |
| Payment-provider secrets not client-exposed | **Verified** |
| Subscription/plan entitlements | **Not applicable** (no such surface) |
| Live end-to-end payment/refund/dispute run | **Not verified** — Production Safety Restriction (§0) |
