---
name: stripe
description: Use when building, modifying, or reviewing any Stripe integration — payments, webhooks, checkout, subscriptions, customer portal, refunds, Connect, tax, or security. Covers API selection, best practices, and project-specific patterns for Quotation Master's per-business Stripe architecture.
---

# Stripe Integration Skill

## When to use

- Building or modifying payment flows (Checkout, Payment Intents, invoices)
- Adding or fixing webhook handlers
- Integrating new payment methods (cards, BACS, bank transfers)
- Working with Stripe Connect or connected accounts
- Reviewing Stripe-related code for security or correctness
- Debugging payment failures, webhook issues, or reconciliation

## Integration routing

| Building… | Recommended API | Details |
|---|---|---|
| One-time payments | Checkout Sessions | `references/payments.md` |
| Custom payment form with embedded UI | Checkout Sessions + Payment Element | `references/payments.md` |
| Saving a payment method for later | Setup Intents | `references/payments.md` |
| Connect platform or marketplace | Accounts v2 (`/v2/core/accounts`) | `references/connect.md` |
| Subscriptions or recurring billing | Billing APIs + Checkout Sessions | `references/billing.md` |
| Webhooks, security, API keys | See security + webhooks references | `references/security.md`, `references/webhooks.md` |

Read the relevant reference file before answering any integration question or writing code.

## Critical rules

1. **Never pass `payment_method_types`** in any Stripe API call (except Terminal `card_present`). Omitting it enables dynamic payment methods — Stripe evaluates 100+ signals to show the most relevant methods per customer. To customize, use `payment_method_configurations` or `excluded_payment_method_types` instead.
2. **Never present webhooks as optional.** They are required for subscriptions, asynchronous payment methods (BACS, bank transfers), and any post-payment side effect. Fulfillment belongs in the webhook handler, not the success page.
3. **Always verify webhook signatures** before processing events. Use the webhook signing secret with `stripe.webhooks.constructEvent()`.
4. **Use `StripeClient` instances**, not the deprecated global/module-level API key pattern.
5. **Prefer restricted API keys (`rk_`)** over secret keys (`sk_`). Follow least-privilege: give each key only the permissions it needs.
6. **Idempotency:** Add idempotency keys to all POST requests for safe retries.

## Project-specific patterns (Quotation Master)

### Per-business Stripe architecture

Each business configures their own Stripe account via `BusinessSettings`:

```
BusinessSettings
├── stripeAccountId      — Connected account ID (acct_xxx)
├── stripePublishableKey — pk_live_xxx or pk_test_xxx
├── stripeWebhookSecret  — whsec_xxx for signature verification
├── stripeEnabled        — boolean toggle
└── bankPaymentReference — prefix for manual bank transfers
```

### Stripe client helper

```ts
// src/server/stripe/index.ts
const stripe = await getStripeClient(businessId);
// Returns null if not configured. Cached per businessId.
// Uses stripeAccount header for connected account API calls.
```

### Payment flow

1. Client clicks "Pay Now" on `/portal/invoices/[id]`
2. `POST /api/invoices/[id]/pay` with `{ paymentMethod: "card" | "bacs_debit" | "bank_transfer" }`
3. For card/BACS: creates Checkout Session → redirects to Stripe-hosted page
4. For bank_transfer: returns manual bank details from `BusinessSettings`
5. Stripe fires webhook → `POST /api/stripe/webhook?businessId=xxx`
6. `handleStripeWebhook()` → `recordStripePayment()` → `recalculateInvoiceStatus()`

### Key files

| File | Purpose |
|---|---|
| `src/server/stripe/index.ts` | `getStripeClient()` — cached SDK per business |
| `src/server/stripe/customers.ts` | `findOrCreateStripeCustomer()` — maps clients to Stripe customers |
| `src/server/stripe/checkout.ts` | `createCheckoutSession()` — card, BACS, bank transfer, partial |
| `src/server/stripe/payments.ts` | `recordStripePayment()` — idempotent, auto-reconciles status |
| `src/server/stripe/webhooks.ts` | `verifyStripeWebhook()`, `handleStripeWebhook()` |
| `src/server/stripe/bank-details.ts` | `getBankTransferDetails()` — manual transfer details |
| `src/app/api/stripe/webhook/route.ts` | Webhook endpoint (raw body, signature verify) |
| `src/app/api/invoices/[id]/pay/route.ts` | Checkout Session creation |
| `src/app/api/invoices/[id]/bank-details/route.ts` | Bank transfer details |
| `src/components/portal/PayInvoiceButton.tsx` | Portal payment UI |
| `src/components/settings/StripeSection.tsx` | Admin Stripe config |
| `prisma/schema.prisma` | `StripeCustomer` model, `BusinessSettings` Stripe fields |

### Money conventions

All monetary values are **integer pence** (BigInt in Prisma, `number` as `Money` in TS). Percentages are **basis points** (1% = 100bp). See `src/lib/money.ts`. Never use floats for money.

### Invoice status lifecycle

```
DRAFT → SENT → PARTIAL (partial payment) → PAID
                   ↓
                OVERDUE (past due date)
                   ↓
                VOID (admin action only)
```

Status is recalculated after every payment via `recalculateInvoiceStatus()`.

## Deprecated APIs — never use

| API | Status | Use instead |
|---|---|---|
| Charges API | Never | Checkout Sessions or PaymentIntents |
| Sources API | Deprecated | Setup Intents |
| Tokens API | Outdated | Setup Intents or Checkout Sessions |
| Card Element | Legacy | Payment Element |

## Common pitfalls

- **Fulfilling on the success page** — customers may never reach it (lost connection, closed tab). Always fulfill in the webhook handler.
- **Hardcoding `payment_method_types: ['card']`** — locks out other eligible methods. Omit for dynamic selection.
- **Not handling async payment methods** — BACS/bank transfers succeed hours/days after checkout. Handle `checkout.session.async_payment_succeeded` and `checkout.session.async_payment_failed`.
- **Skipping webhook signature verification** — allows spoofed events to trigger false fulfillments.
- **Using `findFirst` without `await`** — Prisma returns promises, not values.
- **Storing Stripe keys in source code** — use environment variables or secrets vault.
- **Not testing with Stripe CLI** — use `stripe listen --forward-to` for local webhook testing.

## Key documentation

- [Checkout Sessions](https://docs.stripe.com/payments/checkout)
- [Payment Element](https://docs.stripe.com/payments/payment-element)
- [Webhooks](https://docs.stripe.com/webhooks)
- [Dynamic payment methods](https://docs.stripe.com/payments/payment-methods/dynamic-payment-methods)
- [API key best practices](https://docs.stripe.com/keys-best-practices)
- [Go Live Checklist](https://docs.stripe.com/get-started/checklist/go-live)
