import { db } from "@/server/db";
import { getStripeClient } from "@/server/stripe";
import { randomBytes } from "crypto";

export async function findOrCreateStripeCustomer(
  businessId: string,
  clientId: string,
  email: string,
  name?: string,
): Promise<string> {
  const existing = await db.stripeCustomer.findFirst({
    where: { clientId, businessId },
  });

  if (existing) return existing.stripeCustomerId;

  const stripe = await getStripeClient(businessId);
  if (!stripe) throw new Error("Stripe not configured for this business");

  const idempotencyKey = `cust_${businessId}_${clientId}_${Date.now()}_${randomBytes(4).toString("hex")}`;

  const customer = await stripe.customers.create(
    {
      // Omit rather than send "" — Stripe validates the field when present.
      email: email || undefined,
      name: name ?? undefined,
      metadata: { clientId, businessId },
    },
    { idempotencyKey },
  );

  await db.stripeCustomer.create({
    data: {
      clientId,
      businessId,
      stripeCustomerId: customer.id,
    },
  });

  return customer.id;
}

export async function getStripeCustomerId(
  businessId: string,
  clientId: string,
): Promise<string | null> {
  const record = await db.stripeCustomer.findFirst({
    where: { clientId, businessId },
  });
  return record?.stripeCustomerId ?? null;
}
