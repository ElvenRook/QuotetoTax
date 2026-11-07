import Stripe from "stripe";
import { db } from "@/server/db";

const stripeInstances = new Map<string, Stripe>();

/** Reset the Stripe client cache (test-only). */
export function _resetStripeCache(): void {
  stripeInstances.clear();
}

/** Invalidate the cached Stripe client for a business (call after settings change). */
export function invalidateStripeClient(businessId: string): void {
  stripeInstances.delete(businessId);
}

/**
 * Get a Stripe client configured for a specific connected account.
 * Uses the platform's STRIPE_SECRET_KEY + the business's stripeAccountId.
 * Returns null if Stripe is not configured for this business.
 */
export async function getStripeClient(businessId: string): Promise<Stripe | null> {
  const cached = stripeInstances.get(businessId);
  if (cached) return cached;

  // Platform-level secret key is required — read directly from process.env
  // so tests can set it after module load
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) return null;

  const settings = await db.businessSettings.findUnique({
    where: { businessId },
  });

  // Need stripeEnabled AND a connected account ID
  if (!settings?.stripeEnabled || !settings.stripeAccountId) {
    return null;
  }

  const stripe = new Stripe(secretKey, {
    // SDK v23 pins the API version in its generated types — the literal
    // must match or the client fails to typecheck.
    apiVersion: "2026-10-28.endive",
    stripeAccount: settings.stripeAccountId,
  });

  stripeInstances.set(businessId, stripe);
  return stripe;
}
