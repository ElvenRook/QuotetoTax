import Stripe from "stripe";
import { db } from "@/server/db";
import { env } from "@/lib/env";
import { getStripeClient, invalidateStripeClient } from "@/server/stripe";

export type OnboardingStatus = "pending" | "in_progress" | "active" | "restricted" | "disabled";

export interface OnboardingResult {
  accountId: string;
  url: string;
  expiresAt: Date;
}

export interface OnboardingStatusInfo {
  status: OnboardingStatus;
  accountId: string | null;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  requirements: string[];
}

/**
 * Create a Stripe Connect connected account for a business.
 * Uses Express dashboard so contractors get a simplified Stripe experience.
 */
export async function createConnectedAccount(
  businessId: string,
  email: string,
  displayName: string,
  entityType: "individual" | "company" = "individual",
): Promise<{ accountId: string }> {
  const stripe = await getStripeClient(businessId);
  if (!stripe) throw new Error("Stripe not configured for this business");

  const existing = await db.businessSettings.findUnique({
    where: { businessId },
    select: { stripeAccountId: true },
  });

  if (existing?.stripeAccountId) {
    return { accountId: existing.stripeAccountId };
  }

  const account = await stripe.accounts.create({
    type: "express",
    email,
    business_profile: {
      name: displayName,
      mcc: "1520", // General contractor — fits most trades
      url: env.appUrl,
    },
    capabilities: {
      card_payments: { requested: true },
      transfers: { requested: true },
    },
    settings: {
      payouts: {
        schedule: { interval: "daily" },
      },
    },
    metadata: {
      businessId,
      platform: "quotation-master",
    },
  });

  await db.businessSettings.update({
    where: { businessId },
    data: {
      stripeAccountId: account.id,
      stripeOnboardingStatus: "pending",
      stripeDashboardType: "express",
      stripeAccountType: entityType,
      stripeEnabled: true,
    },
  });

  invalidateStripeClient(businessId);

  return { accountId: account.id };
}

/**
 * Generate an Account Link for the connected account's hosted onboarding.
 * Links are single-use and expire in ~10 minutes.
 */
export async function generateOnboardingLink(
  businessId: string,
  returnUrl: string,
  refreshUrl: string,
): Promise<OnboardingResult> {
  const settings = await db.businessSettings.findUnique({
    where: { businessId },
    select: { stripeAccountId: true, stripeOnboardingStatus: true },
  });

  if (!settings?.stripeAccountId) {
    throw new Error("No connected account found. Create one first.");
  }

  const stripe = await getStripeClient(businessId);
  if (!stripe) throw new Error("Stripe not configured");

  const accountLink = await stripe.accountLinks.create({
    account: settings.stripeAccountId,
    refresh_url: refreshUrl,
    return_url: returnUrl,
    type: "account_onboarding",
  });

  if (settings.stripeOnboardingStatus === "pending") {
    await db.businessSettings.update({
      where: { businessId },
      data: { stripeOnboardingStatus: "in_progress" },
    });
  }

  return {
    accountId: settings.stripeAccountId,
    url: accountLink.url,
    expiresAt: new Date(accountLink.expires_at * 1000),
  };
}

/**
 * Process an account.updated webhook event from Stripe.
 * Updates the local onboarding status based on the account's current state.
 */
export async function handleAccountUpdated(
  businessId: string,
  account: Stripe.Account,
): Promise<{ status: OnboardingStatus; message: string }> {
  const chargesEnabled = account.charges_enabled ?? false;
  const payoutsEnabled = account.payouts_enabled ?? false;

  let status: OnboardingStatus;
  let requirements: string[] = [];

  if (account.requirements?.disabled_reason) {
    status = "disabled";
    requirements = account.requirements?.currently_due ?? [];
  } else if (chargesEnabled && payoutsEnabled) {
    status = "active";
  } else if (
    account.requirements?.currently_due &&
    account.requirements.currently_due.length > 0
  ) {
    status = "restricted";
    requirements = account.requirements.currently_due;
  } else {
    status = "in_progress";
    requirements = account.requirements?.eventually_due ?? [];
  }

  await db.businessSettings.update({
    where: { businessId },
    data: {
      stripeOnboardingStatus: status,
      stripeChargesEnabled: chargesEnabled,
      stripePayoutsEnabled: payoutsEnabled,
    },
  });

  invalidateStripeClient(businessId);

  return {
    status,
    message: `Account ${account.id} updated: ${status}${
      requirements.length > 0 ? ` (${requirements.length} requirements)` : ""
    }`,
  };
}

/**
 * Get the current onboarding status for a business.
 */
export async function getOnboardingStatus(
  businessId: string,
): Promise<OnboardingStatusInfo> {
  const settings = await db.businessSettings.findUnique({
    where: { businessId },
    select: {
      stripeAccountId: true,
      stripeOnboardingStatus: true,
      stripeChargesEnabled: true,
      stripePayoutsEnabled: true,
    },
  });

  if (!settings?.stripeAccountId) {
    return {
      status: "pending",
      accountId: null,
      chargesEnabled: false,
      payoutsEnabled: false,
      requirements: [],
    };
  }

  let requirements: string[] = [];

  if (settings.stripeOnboardingStatus === "restricted") {
    const stripe = await getStripeClient(businessId);
    if (stripe) {
      try {
        const account = await stripe.accounts.retrieve(settings.stripeAccountId);
        requirements = account.requirements?.currently_due ?? [];
      } catch {
        // If we can't reach Stripe, return what we have locally
      }
    }
  }

  return {
    status: (settings.stripeOnboardingStatus as OnboardingStatus) ?? "pending",
    accountId: settings.stripeAccountId,
    chargesEnabled: settings.stripeChargesEnabled,
    payoutsEnabled: settings.stripePayoutsEnabled,
    requirements,
  };
}
