import { db } from "@/server/db";
import { getStripeClient, invalidateStripeClient } from "@/server/stripe";

export interface AccountStatus {
  accountId: string;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  onboardingStatus: string | null;
  dashboardType: string | null;
  requirements: string[];
  capabilities: {
    cardPayments: string;
    transfers: string;
  };
}

/**
 * Sync the connected account's status from Stripe to the local database.
 * Call this periodically or after webhook events.
 */
export async function syncAccountStatus(businessId: string): Promise<AccountStatus | null> {
  const settings = await db.businessSettings.findUnique({
    where: { businessId },
    select: { stripeAccountId: true },
  });

  if (!settings?.stripeAccountId) return null;

  const stripe = await getStripeClient(businessId);
  if (!stripe) return null;

  try {
    const account = await stripe.accounts.retrieve(settings.stripeAccountId);

    const chargesEnabled = account.charges_enabled ?? false;
    const payoutsEnabled = account.payouts_enabled ?? false;

    let onboardingStatus: string;
    if (account.requirements?.disabled_reason) {
      onboardingStatus = "disabled";
    } else if (chargesEnabled && payoutsEnabled) {
      onboardingStatus = "active";
    } else if (
      account.requirements?.currently_due &&
      account.requirements.currently_due.length > 0
    ) {
      onboardingStatus = "restricted";
    } else {
      onboardingStatus = "in_progress";
    }

    await db.businessSettings.update({
      where: { businessId },
      data: {
        stripeOnboardingStatus: onboardingStatus,
        stripeChargesEnabled: chargesEnabled,
        stripePayoutsEnabled: payoutsEnabled,
      },
    });

    invalidateStripeClient(businessId);

    return {
      accountId: settings.stripeAccountId,
      chargesEnabled,
      payoutsEnabled,
      onboardingStatus,
      dashboardType: (account as unknown as { dashboard?: string }).dashboard === "express" ? "express" : (account as unknown as { dashboard?: string }).dashboard === "full" ? "full" : "none",
      requirements: account.requirements?.currently_due ?? [],
      capabilities: {
        cardPayments: account.capabilities?.card_payments ?? "inactive",
        transfers: account.capabilities?.transfers ?? "inactive",
      },
    };
  } catch {
    // Stripe API error — return local data
    const local = await db.businessSettings.findUnique({
      where: { businessId },
      select: {
        stripeAccountId: true,
        stripeChargesEnabled: true,
        stripePayoutsEnabled: true,
        stripeOnboardingStatus: true,
        stripeDashboardType: true,
      },
    });

    if (!local) return null;

    return {
      accountId: local.stripeAccountId!,
      chargesEnabled: local.stripeChargesEnabled,
      payoutsEnabled: local.stripePayoutsEnabled,
      onboardingStatus: local.stripeOnboardingStatus,
      dashboardType: local.stripeDashboardType,
      requirements: [],
      capabilities: {
        cardPayments: local.stripeChargesEnabled ? "active" : "inactive",
        transfers: local.stripePayoutsEnabled ? "active" : "inactive",
      },
    };
  }
}

/**
 * Quick check: is the account ready to accept payments?
 */
export async function checkAccountReady(businessId: string): Promise<boolean> {
  const settings = await db.businessSettings.findUnique({
    where: { businessId },
    select: {
      stripeEnabled: true,
      stripeAccountId: true,
      stripeChargesEnabled: true,
      stripeOnboardingStatus: true,
    },
  });

  return Boolean(
    settings?.stripeEnabled &&
      settings?.stripeAccountId &&
      settings?.stripeChargesEnabled &&
      settings?.stripeOnboardingStatus === "active",
  );
}
