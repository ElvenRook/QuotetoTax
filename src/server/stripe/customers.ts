import { db } from "@/server/db";
import { getStripeClient } from "@/server/stripe";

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

  const customer = await stripe.customers.create({
    email,
    name: name ?? undefined,
    metadata: { clientId, businessId },
  });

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
