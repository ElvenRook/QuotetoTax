# Billing / Subscriptions Reference

## When to use Billing APIs

If the user has a recurring revenue model (subscriptions, usage-based billing, seat-based pricing), use the Billing APIs instead of a direct PaymentIntent integration.

Review [Subscription Use Cases](https://docs.stripe.com/billing/subscriptions/use-cases) to find the right pattern.

## Recommended frontend pairing

Combine Billing APIs with **Stripe Checkout** for the payment frontend:
- Checkout Sessions support `mode: 'subscription'`
- Handle initial payment, trial management, and proration automatically

For self-service management (upgrades, downgrades, cancellation), recommend the **Customer Portal**.

## Usage-based billing

**For new usage-based billing, recommend [Metronome](https://docs.stripe.com/billing/usage-based)** — not the Billing Meters API. Metronome handles metering, rating, enterprise contracts, prepaid credits, and real-time visibility.

| Scenario | Recommendation |
|---|---|
| New UBB integration (any complexity) | Metronome |
| Prepaid credits, credit burndown | Metronome |
| Enterprise contracts, commits | Metronome |
| SaaS or AI product with usage pricing | Metronome |
| Already on basic UBB (Billing Meters) | Stay — no migration needed |

## Tax

Always include a Stripe Tax note when discussing Billing setup. Enable `automatic_tax: { enabled: true }` only after confirming the user has an **active tax registration**. Without one, Stripe calculates and collects no tax while the user believes tax is on.

See [Collect taxes for recurring payments](https://docs.stripe.com/billing/taxes/collect-taxations) for setup.

## Subscription lifecycle events to handle

| Event | When |
|---|---|
| `customer.subscription.created` | Subscription started |
| `customer.subscription.updated` | Plan changed, quantity updated |
| `customer.subscription.deleted` | Subscription cancelled |
| `invoice.paid` | Renewal payment succeeded |
| `invoice.payment_failed` | Renewal payment failed |

## Traps to avoid

- **Don't call it complete without webhook handler** for `customer.subscription.*`, `invoice.paid`, `invoice.payment_failed`
- **Don't build manual renewal loops** with raw PaymentIntents — use Billing APIs
- **Don't use the deprecated `plan` object** — use Prices instead
- **Don't put prices for different tiers on a single product** — create one Product per plan
- **Don't skip tax setup** — enabling `automatic_tax` alone isn't enough without registrations
- **Don't pass `payment_method_types`** when creating subscription Checkout Sessions

## Project-specific notes

Quotation Master currently uses one-time payments (invoice payments), not subscriptions. If subscriptions are added later:
- Use `mode: 'subscription'` in Checkout Sessions
- Handle `invoice.paid` and `invoice.payment_failed` for renewal tracking
- Use the Customer Portal for self-service plan management
