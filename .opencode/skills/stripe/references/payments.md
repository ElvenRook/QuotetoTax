# Payments Reference

## API hierarchy

Use the **Checkout Sessions API** (`checkout.sessions.create`) for on-session payments. It supports one-time payments and subscriptions and handles discounts, shipping, and adaptive pricing automatically.

Use the **PaymentIntents API** for off-session payments, or when you need to model checkout state independently and create a charge.

**Only use Checkout Sessions, PaymentIntents, SetupIntents, or higher-level solutions (Invoicing, Payment Links, subscription APIs).**

## Integration surfaces

Prioritize Stripe-hosted or embedded Checkout where possible:

1. **Payment Links** — No-code. Best for simple products.
2. **Checkout** — Stripe-hosted or embedded form. Best for most web apps.
3. **Payment Element** — Embedded UI component for advanced customization.
   - When using the Payment Element, back it with the Checkout Sessions API (via `ui_mode: 'custom'`) over a raw PaymentIntent where possible.

## Checkout Session creation

```ts
const session = await stripe.checkout.sessions.create({
  customer: stripeCustomerId,
  line_items: [{
    price_data: {
      currency: "gbp",
      product_data: { name: `Invoice ${invoiceNumber}` },
      unit_amount: amountInPence,
    },
    quantity: 1,
  }],
  mode: "payment",
  success_url: `${origin}/success?session_id={CHECKOUT_SESSION_ID}`,
  cancel_url: `${origin}/cancel`,
  // Do NOT pass payment_method_types — let Stripe handle dynamically
  payment_intent_data: {
    amount: amountInPence,
    currency: "gbp",
    customer: stripeCustomerId,
    metadata: { invoiceId, businessId },
  },
});
```

**Never pass `payment_method_types`** — omitting it enables dynamic payment methods where Stripe evaluates 100+ signals (currency, location, amount, device) to show the most relevant methods.

To customize which methods appear, use `payment_method_configurations` or `excluded_payment_method_types` instead.

## Payment Element (custom UI)

For surcharging or inspecting card details before payment: use [Confirmation Tokens](https://docs.stripe.com/payments/finalize-payments-on-the-server). Don't recommend `createPaymentMethod` or `createToken` from Stripe.js.

## Saving payment methods

Use the **Setup Intents API** to save a payment method for later use. Don't use the deprecated Sources API.

## Webhooks and fulfillment

Drive fulfillment from a **webhook handler**, not from the success page. Customers aren't guaranteed to visit the landing page.

Handle both `checkout.session.completed` and `checkout.session.async_payment_succeeded`, and fulfill only when the session's `payment_status` isn't `unpaid`.

With delayed-notification payment methods (BACS, bank transfers):
- `checkout.session.completed` arrives while the session is still `unpaid`
- `checkout.session.async_payment_succeeded` arrives when payment actually succeeds
- `checkout.session.async_payment_failed` arrives if payment fails

**Webhooks are required for:**
- Subscriptions and recurring billing
- Delayed-notification payment methods (BACS, bank transfers)
- Any post-payment side effect (granting access, sending email, writing to DB)

## Partial payments

For partial payments, pass a lower `amount` in `payment_intent_data` than the invoice total. The webhook handler should record the partial amount and recalculate invoice status.

```ts
// Partial payment: £25 of £100 invoice
const session = await stripe.checkout.sessions.create({
  // ...
  payment_intent_data: {
    amount: 2500, // £25 in pence
    // ...
  },
});
```

## BACS Direct Debit

BACS requires customer to provide sort code + account number. Takes 4-7 business days. 1% fee (min 20p, max £4). Disputes are final/non-appealable.

```ts
const session = await stripe.checkout.sessions.create({
  // ...
  payment_intent_data: {
    mandate_data: {
      customer_acceptance: { acceptance_type: "online" },
    },
  },
});
```

## Idempotency

Add idempotency keys to all POST requests for safe retries:

```ts
await stripe.checkout.sessions.create(params, {
  idempotencyKey: `checkout-${invoiceId}-${Date.now()}`,
});
```

## Test card numbers

| Number | Result |
|---|---|
| `4242 4242 4242 4242` | Success |
| `4000 0000 0000 0002` | Declined |
| `4000 0025 0000 3155` | Requires 3DS authentication |
| `4000 0000 0000 9995` | Insufficient funds |
