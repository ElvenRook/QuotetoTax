import Stripe from "stripe";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/server/db";
import { env } from "@/lib/env";
import { claimEvent, releaseEvent } from "@/server/webhook-dedupe";
import { recordStripePayment, recordStripeRefund } from "@/server/stripe/payments";
import { handleAccountUpdated } from "@/server/stripe/onboarding";

// ---------------------------------------------------------------------------
// Event replay protection — durable (Postgres) dedup by event id via
// claimEvent/releaseEvent (F-4). Prevents replayed or duplicate webhook
// deliveries from causing side effects; survives restarts and instances.
// ---------------------------------------------------------------------------

/**
 * F-6: structural envelope check on the signed event before any dispatch.
 * Stripe's SDK already validated the signature; this guards the fields the
 * handlers rely on (id/type/data.object) against malformed constructs.
 * Returns null when the envelope doesn't match.
 */
const stripeEventEnvelopeSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  data: z.object({ object: z.unknown() }),
  account: z.string().nullish(),
  created: z.number().optional(),
});

/**
 * Verify a Stripe webhook signature using the platform-level webhook secret.
 * Returns null if the secret is not configured, the signature is invalid, or
 * the verified event fails envelope validation.
 * Tenant scoping never comes from a caller-supplied id — it is resolved from
 * the signed event itself (findBusinessFromEvent).
 */
export async function verifyStripeWebhook(
  body: string | Buffer,
  signature: string,
): Promise<Stripe.Event | null> {
  const signingSecret = env.stripeWebhookSecret;

  if (!signingSecret) {
    console.error(
      "[stripe-webhook] CRITICAL: STRIPE_WEBHOOK_SECRET not configured — " +
        "denying all webhook events. Set the env var to enable webhooks.",
    );
    return null;
  }

  try {
    const event = Stripe.webhooks.constructEvent(body, signature, signingSecret);
    const envelope = stripeEventEnvelopeSchema.safeParse(event);
    if (!envelope.success) {
      console.error(`[stripe-webhook] Rejected event with malformed envelope (type: ${(event as { type?: string }).type ?? "unknown"})`);
      return null;
    }
    return event;
  } catch {
    return null;
  }
}

/**
 * Find the businessId from a Stripe webhook event.
 * For Connect events, looks up by stripeAccountId.
 * Falls back to metadata.businessId for legacy events.
 */
export async function findBusinessFromEvent(event: Stripe.Event): Promise<string | null> {
  // Connect events have the account in the event's account field
  const evt = event as unknown as { account?: string };
  const accountId = evt.account;

  if (accountId) {
    const settings = await db.businessSettings.findFirst({
      where: { stripeAccountId: accountId },
      select: { businessId: true },
    });
    if (settings) return settings.businessId;
  }

  // Fall back to metadata on the event object
  const obj = event.data.object as unknown as { metadata?: Record<string, unknown> };
  const metadata = obj?.metadata;
  if (metadata?.businessId && typeof metadata.businessId === "string") {
    return metadata.businessId;
  }

  return null;
}

export async function handleStripeWebhook(
  event: Stripe.Event,
): Promise<{ handled: boolean; message: string }> {
  // Reject duplicate / replayed events — claim the event id in Postgres
  // before any side effects (F-4). The claim is released when processing
  // throws (WH-01): Stripe delivers at-least-once and retries on 5xx, so a
  // transient failure must not be swallowed as a duplicate — that would
  // silently drop payment events.
  const fresh = await claimEvent("stripe", event.id);
  if (!fresh) {
    return { handled: true, message: `Duplicate event ${event.id} — skipping` };
  }

  try {
    return await dispatchByType(event);
  } catch (e) {
    await releaseEvent("stripe", event.id);
    throw e;
  }
}

async function dispatchByType(
  event: Stripe.Event,
): Promise<{ handled: boolean; message: string }> {
  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      return handleCheckoutCompleted(session);
    }
    case "checkout.session.async_payment_succeeded": {
      const session = event.data.object as Stripe.Checkout.Session;
      return handleAsyncPaymentSucceeded(session);
    }
    case "checkout.session.async_payment_failed": {
      const session = event.data.object as Stripe.Checkout.Session;
      return handleAsyncPaymentFailed(session);
    }
    case "payment_intent.succeeded": {
      const pi = event.data.object as Stripe.PaymentIntent;
      return handlePaymentIntentSucceeded(pi);
    }
    case "payment_intent.payment_failed": {
      const pi = event.data.object as Stripe.PaymentIntent;
      return handlePaymentIntentFailed(pi);
    }
    case "account.updated": {
      const account = event.data.object as Stripe.Account;
      return handleAccountUpdate(account);
    }
    case "charge.refunded": {
      const charge = event.data.object as Stripe.Charge;
      return handleChargeRefunded(charge);
    }
    case "charge.dispute.created": {
      const dispute = event.data.object as Stripe.Dispute;
      return handleDisputeCreated(dispute);
    }
    case "charge.dispute.closed": {
      const dispute = event.data.object as Stripe.Dispute;
      return handleDisputeClosed(dispute);
    }
    default:
      return { handled: false, message: `Unhandled event type: ${event.type}` };
  }
}

async function handleCheckoutCompleted(
  session: Stripe.Checkout.Session,
): Promise<{ handled: boolean; message: string }> {
  const { invoiceId, invoiceNumber, businessId } = session.metadata ?? {};

  if (!invoiceId || !businessId) {
    return { handled: false, message: "Missing required metadata on session" };
  }

  if (session.payment_status === "unpaid") {
    return { handled: true, message: `Checkout session ${session.id} awaiting bank transfer` };
  }

  if (session.payment_intent && typeof session.payment_intent === "string") {
    let result;
    try {
      result = await recordStripePayment({
        businessId,
        invoiceId,
        amountPence: session.amount_total ?? 0,
        currency: session.currency ?? undefined,
        stripeSessionId: session.id,
        stripePaymentIntentId: session.payment_intent,
        paymentRef: `stripe-${session.id}`,
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        return { handled: true, message: "Payment already recorded (duplicate)" };
      }
      throw e;
    }

    return {
      handled: true,
      message: result.success
        ? `Payment recorded for invoice ${invoiceNumber}`
        : result.reason ?? "Payment already recorded",
    };
  }

  return { handled: true, message: `Checkout session ${session.id} completed (no payment intent)` };
}

async function handleAsyncPaymentSucceeded(
  session: Stripe.Checkout.Session,
): Promise<{ handled: boolean; message: string }> {
  const { invoiceId, invoiceNumber, businessId } = session.metadata ?? {};

  if (!invoiceId || !businessId) {
    return { handled: false, message: "Missing required metadata on session" };
  }

  if (session.payment_intent && typeof session.payment_intent === "string") {
    const existing = await db.invoicePayment.findFirst({
      where: { stripePaymentIntentId: session.payment_intent },
    });

    if (existing) {
      return { handled: true, message: "Async payment already recorded" };
    }

    let result;
    try {
      result = await recordStripePayment({
        businessId,
        invoiceId,
        amountPence: session.amount_total ?? 0,
        currency: session.currency ?? undefined,
        stripeSessionId: session.id,
        stripePaymentIntentId: session.payment_intent,
        paymentRef: `stripe-async-${session.id}`,
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        return { handled: true, message: "Async payment already recorded (duplicate)" };
      }
      throw e;
    }

    return {
      handled: true,
      message: result.success
        ? `Async payment recorded for invoice ${invoiceNumber}`
        : result.reason ?? "Payment already recorded",
    };
  }

  return { handled: true, message: `Async payment succeeded for session ${session.id} (no payment intent)` };
}

async function handleAsyncPaymentFailed(
  session: Stripe.Checkout.Session,
): Promise<{ handled: boolean; message: string }> {
  const { invoiceId, businessId } = session.metadata ?? {};

  if (!invoiceId || !businessId) {
    return { handled: false, message: "Missing required metadata on session" };
  }

  console.error(
    `[stripe-webhook] Async payment failed for invoice ${invoiceId}, session ${session.id}`,
  );

  return { handled: true, message: `Async payment failed for session ${session.id} — not recorded` };
}

async function handlePaymentIntentSucceeded(
  paymentIntent: Stripe.PaymentIntent,
): Promise<{ handled: boolean; message: string }> {
  const { invoiceId, invoiceNumber, businessId } = paymentIntent.metadata ?? {};

  if (!invoiceId || !businessId) {
    return { handled: false, message: "Missing required metadata on payment intent" };
  }

  const existing = await db.invoicePayment.findFirst({
    where: { stripePaymentIntentId: paymentIntent.id },
  });

  if (existing) {
    return { handled: true, message: "Payment intent already recorded" };
  }

  let result;
  try {
    result = await recordStripePayment({
      businessId,
      invoiceId,
      amountPence: paymentIntent.amount_received,
      currency: paymentIntent.currency,
      stripePaymentIntentId: paymentIntent.id,
      paymentRef: `stripe-pi-${paymentIntent.id}`,
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { handled: true, message: "Payment intent already recorded (duplicate)" };
    }
    throw e;
  }

  return {
    handled: true,
    message: result.success
      ? `Payment intent recorded for invoice ${invoiceNumber}`
      : result.reason ?? "Payment already recorded",
  };
}

async function handlePaymentIntentFailed(
  paymentIntent: Stripe.PaymentIntent,
): Promise<{ handled: boolean; message: string }> {
  const { invoiceId, businessId } = paymentIntent.metadata ?? {};

  if (!invoiceId || !businessId) {
    return { handled: false, message: "Missing required metadata" };
  }

  console.error(
    `[stripe-webhook] Payment failed for invoice ${invoiceId}: ${paymentIntent.last_payment_error?.message ?? "unknown error"}`,
  );

  return { handled: true, message: `Payment intent ${paymentIntent.id} failed — not recorded` };
}

async function handleAccountUpdate(
  account: Stripe.Account,
): Promise<{ handled: boolean; message: string }> {
  const { businessId } = account.metadata ?? {};

  if (!businessId) {
    // Try to find business by account ID
    const settings = await db.businessSettings.findFirst({
      where: { stripeAccountId: account.id },
      select: { businessId: true },
    });
    if (!settings) {
      return { handled: false, message: `No business found for account ${account.id}` };
    }
    const result = await handleAccountUpdated(settings.businessId, account);
    return { handled: true, message: result.message };
  }

  const result = await handleAccountUpdated(businessId, account);
  return { handled: true, message: result.message };
}

async function handleChargeRefunded(
  charge: Stripe.Charge,
): Promise<{ handled: boolean; message: string }> {
  const paymentIntentId = charge.payment_intent as string | null;
  if (!paymentIntentId) {
    return { handled: false, message: "Charge has no payment intent" };
  }

  // PAY-03: refunds are recorded as negative ledger entries and the invoice
  // status is recalculated, so a refunded payment stops counting as paid.
  // Idempotency: the refund row is keyed by payment intent and set to Stripe's
  // cumulative amount_refunded - re-deliveries converge, never double-apply.
  const refundAmount = charge.amount_refunded ?? 0;
  const result = await recordStripeRefund({
    paymentIntentId,
    chargeId: charge.id,
    amountRefunded: refundAmount,
  });

  if (!result.success) {
    if (result.reason?.startsWith("No payment found")) {
      return { handled: false, message: result.reason };
    }
    console.warn(`[stripe-webhook] Refund not recorded for PI ${paymentIntentId}: ${result.reason}`);
    return { handled: true, message: result.reason ?? "Refund not recorded" };
  }

  console.log(
    `[stripe-webhook] Charge refunded for payment ${result.paymentId}: £${(refundAmount / 100).toFixed(2)} (invoice status: ${result.status})`,
  );

  return {
    handled: true,
    message: `Refund of £${(refundAmount / 100).toFixed(2)} recorded for payment ${result.paymentId}`,
  };
}

/**
 * Append a marker-guarded audit note to the payment row backing a payment
 * intent (used by dispute events). Returns "no-payment" when the PI is not in
 * the ledger, "already" when the marker exists, else "annotated".
 */
async function annotatePaymentNotes(
  paymentIntentId: string,
  marker: string,
  entry: string,
): Promise<string> {
  const payment = await db.invoicePayment.findFirst({
    where: { stripePaymentIntentId: paymentIntentId },
  });
  if (!payment) return "no-payment";
  if (payment.notes?.includes(marker)) return "already";
  await db.invoicePayment.update({
    where: { id: payment.id },
    data: { notes: `${payment.notes ?? ""} | ${entry}` },
  });
  return "annotated";
}

async function handleDisputeCreated(
  dispute: Stripe.Dispute,
): Promise<{ handled: boolean; message: string }> {
  const paymentIntentId = dispute.payment_intent as string | null;
  if (!paymentIntentId) {
    return { handled: false, message: "Charge has no payment intent" };
  }

  console.warn(
    `[stripe-webhook] Dispute created for PI ${paymentIntentId}: reason=${dispute.reason}, amount=£${(dispute.amount / 100).toFixed(2)}`,
  );

  // PAY-07: leave a durable trail on the affected payment row (idempotent).
  await annotatePaymentNotes(
    paymentIntentId,
    "Dispute opened:",
    `Dispute opened: ${dispute.reason ?? "unknown"} £${(dispute.amount / 100).toFixed(2)} (${new Date().toISOString()})`,
  );

  return {
    handled: true,
    message: `Dispute created for PI ${paymentIntentId}: £${(dispute.amount / 100).toFixed(2)}`,
  };
}

async function handleDisputeClosed(
  dispute: Stripe.Dispute,
): Promise<{ handled: boolean; message: string }> {
  const paymentIntentId = dispute.payment_intent as string | null;
  if (!paymentIntentId) {
    return { handled: false, message: "Charge has no payment intent" };
  }

  const outcome = dispute.status;
  console.log(
    `[stripe-webhook] Dispute closed for PI ${paymentIntentId}: outcome=${outcome}`,
  );

  // PAY-07: record the outcome on the payment row (idempotent). A lost dispute
  // debits the connected account - the financial reversal is still an operator
  // action (see audit report residual); this makes the case visible in-app.
  await annotatePaymentNotes(
    paymentIntentId,
    "Dispute closed:",
    `Dispute closed: ${outcome ?? "unknown"} (${new Date().toISOString()})`,
  );

  return {
    handled: true,
    message: `Dispute closed for PI ${paymentIntentId}: ${outcome}`,
  };
}
