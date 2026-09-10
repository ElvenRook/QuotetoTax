# Webhooks Reference

## Why webhooks are required

Webhooks are the **only reliable way** to know when asynchronous payments complete. The success page is unreliable — customers may never reach it (lost connection, closed tab, browser crash).

## Signature verification

Always verify webhook signatures before processing:

```ts
import Stripe from "stripe";

export function verifyStripeWebhook(
  body: string | Buffer,
  signature: string,
  signingSecret: string,
): Stripe.Event | null {
  try {
    return stripe.webhooks.constructEvent(body, signature, signingSecret);
  } catch {
    return null; // Invalid signature
  }
}
```

## Raw body access (Next.js App Router)

Webhook endpoints need the raw request body for signature verification. In Next.js App Router:

```ts
// src/app/api/stripe/webhook/route.ts
export const runtime = "nodejs"; // Required for raw body access

export async function POST(req: NextRequest) {
  const body = await req.text(); // Raw text, not JSON
  const signature = req.headers.get("stripe-signature");
  // ...
}
```

## Essential event types

| Event | When | Action |
|---|---|---|
| `checkout.session.completed` | Checkout Session created | Check `payment_status` before fulfilling |
| `checkout.session.async_payment_succeeded` | Async payment (BACS) confirmed | Fulfill the order |
| `checkout.session.async_payment_failed` | Async payment failed | Notify customer, update status |
| `payment_intent.succeeded` | Payment confirmed | Record payment, update invoice |
| `payment_intent.payment_failed` | Payment failed | Log error, don't record payment |
| `invoice.paid` | Invoice paid (subscriptions) | Update subscription status |
| `invoice.payment_failed` | Invoice payment failed | Retry or notify |
| `customer.subscription.updated` | Subscription changed | Update access |
| `customer.subscription.deleted` | Subscription cancelled | Revoke access |

## Event dispatch pattern

```ts
export async function handleStripeWebhook(event: Stripe.Event) {
  switch (event.type) {
    case "checkout.session.completed":
      return handleCheckoutCompleted(event.data.object);
    case "checkout.session.async_payment_succeeded":
      return handleAsyncPaymentSucceeded(event.data.object);
    case "payment_intent.succeeded":
      return handlePaymentIntentSucceeded(event.data.object);
    default:
      return { handled: false };
  }
}
```

## Idempotency

Webhook handlers must be idempotent — Stripe may deliver the same event multiple times. Check for existing records before creating:

```ts
const existing = await db.payment.findFirst({
  where: { stripePaymentIntentId: paymentIntent.id },
});
if (existing) return; // Already processed
```

## Retry behavior

Stripe retries webhook delivery with exponential backoff:
- Up to 3 days for most events
- Up to 7 days for some event types
- Your endpoint must return `2xx` within 30 seconds

## Testing with Stripe CLI

```bash
# Install and login
npm i -g @stripe/cli
stripe login

# Forward events to local endpoint
stripe listen --forward-to http://localhost:3000/api/stripe/webhook

# Trigger test events
stripe trigger checkout.session.completed
stripe trigger payment_intent.succeeded
```

The CLI prints a webhook signing secret (`whsec_xxx`) — use this for local testing.

## Production checklist

1. Register webhook endpoint in Stripe Dashboard
2. Select events to listen for (don't select all — pick only what you need)
3. Use the production signing secret (different from test)
4. Verify signatures on every request
5. Return `2xx` quickly — do heavy work asynchronously
6. Log failed webhook deliveries for debugging
7. Consider allowlisting Stripe's IP addresses for defense in depth

## Common pitfalls

- **Not verifying signatures** — allows spoofed events
- **Doing heavy work in the webhook handler** — return `2xx` fast, queue background work
- **Not handling retries** — same event may arrive multiple times
- **Fulfilling on the success page only** — customers may never reach it
- **Ignoring `async_payment_succeeded`** — BACS payments aren't complete when `checkout.session.completed` fires
