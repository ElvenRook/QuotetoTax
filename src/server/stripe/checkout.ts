import { getStripeClient } from "@/server/stripe";
import { findOrCreateStripeCustomer } from "@/server/stripe/customers";
import { getPlatformFeeBp, calculatePlatformFee } from "@/server/stripe/fees";
import { randomBytes } from "crypto";

export type PaymentMethodType = "card" | "bacs_debit" | "bank_transfer";

export interface CreateCheckoutSessionParams {
  businessId: string;
  clientId: string;
  invoiceId: string;
  invoiceNumber: string;
  amountPence: number;
  currency?: string;
  paymentMethod: PaymentMethodType;
  clientEmail: string;
  clientName?: string;
  successUrl: string;
  cancelUrl: string;
  isPartialPayment?: boolean;
  /** Stable key so a retried request reuses the same Stripe session instead of
   *  creating a duplicate charge path. Omitted → a random key is generated. */
  idempotencyKey?: string;
}

export interface CheckoutSessionResult {
  sessionId: string;
  url: string;
  expiresAt: Date;
}

/**
 * Create a Stripe Checkout Session for an invoice payment.
 *
 * Best practice: omit `payment_method_types` entirely for card and BACS to
 * enable Stripe's dynamic payment method selection. The only exception is
 * bank_transfer which requires `customer_balance` for virtual accounts.
 */
export async function createCheckoutSession(
  params: CreateCheckoutSessionParams,
): Promise<CheckoutSessionResult> {
  const {
    businessId,
    clientId,
    invoiceId,
    invoiceNumber,
    amountPence,
    currency = "gbp",
    paymentMethod,
    clientEmail,
    clientName,
    successUrl,
    cancelUrl,
  } = params;

  const stripe = await getStripeClient(businessId);
  if (!stripe) throw new Error("Stripe not configured for this business");

  // PAY-04: normalise + validate the currency before it reaches Stripe. The
  // pay route passes the invoice's currency so the charge and the ledger row
  // can never diverge (the webhook verifies the match again, fail-closed).
  const normalisedCurrency = currency.toLowerCase();
  if (!/^[a-z]{3}$/.test(normalisedCurrency)) {
    throw new Error("Unsupported currency for checkout");
  }

  const stripeCustomerId = await findOrCreateStripeCustomer(
    businessId,
    clientId,
    clientEmail,
    clientName,
  );

  const amount = Math.round(amountPence);
  const description = `Invoice ${invoiceNumber} — £${(amount / 100).toFixed(2)}`;

  // Calculate platform fee (percentage per payment)
  const feeBp = await getPlatformFeeBp(businessId);
  const platformFee = calculatePlatformFee(amount, feeBp);

  const paymentIntentData: Record<string, unknown> = {
    amount,
    currency: normalisedCurrency,
    customer: stripeCustomerId,
    description,
    metadata: {
      invoiceId,
      invoiceNumber,
      clientId,
      businessId,
      paymentMethod,
      platformFeeBp: String(feeBp),
    },
    // Only set a receipt address when we actually have one — Stripe rejects an
    // empty `receipt_email` and the invoice may have no client email at all.
    ...(clientEmail ? { receipt_email: clientEmail } : {}),
  };

  // Add platform fee if configured
  if (platformFee > 0) {
    paymentIntentData.application_fee_amount = platformFee;
  }

  // For BACS, configure the mandate data for online acceptance
  if (paymentMethod === "bacs_debit") {
    paymentIntentData.mandate_data = {
      customer_acceptance: { acceptance_type: "online" },
    };
  }

  const sessionParams: Record<string, unknown> = {
    customer: stripeCustomerId,
    // Do NOT pass payment_method_types for card/BACS — omitting enables
    // dynamic payment methods where Stripe auto-selects the best options.
    // The only exception is bank_transfer which needs customer_balance for
    // Stripe virtual accounts (SDK v23 removed payment_method_types from
    // Checkout params; allowed_payment_method_types is its replacement).
    ...(paymentMethod === "bank_transfer"
      ? { allowed_payment_method_types: ["customer_balance"] }
      : {}),
    line_items: [
      {
        price_data: {
          currency: normalisedCurrency,
          product_data: {
            name: `Invoice ${invoiceNumber}`,
            description,
          },
          unit_amount: amount,
        },
        quantity: 1,
      },
    ],
    mode: "payment" as const,
    success_url: successUrl,
    cancel_url: cancelUrl,
    ...(clientEmail ? { customer_email: clientEmail } : {}),
    metadata: {
      invoiceId,
      invoiceNumber,
      clientId,
      businessId,
      paymentMethod,
      isPartialPayment: String(params.isPartialPayment ?? false),
    },
    payment_intent_data: paymentIntentData,
  };

  const idempotencyKey =
    params.idempotencyKey ?? `checkout_${invoiceId}_${Date.now()}_${randomBytes(8).toString("hex")}`;

  const session = await stripe.checkout.sessions.create(
    sessionParams as Parameters<typeof stripe.checkout.sessions.create>[0],
    { idempotencyKey },
  );

  if (!session.url) {
    throw new Error("Failed to create Stripe Checkout Session: no URL returned");
  }

  return {
    sessionId: session.id,
    url: session.url,
    expiresAt: new Date(session.expires_at * 1000),
  };
}
