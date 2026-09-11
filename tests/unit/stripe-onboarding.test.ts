import { describe, expect, it, vi, beforeEach } from "vitest";

// ---------------------------------------------------------------------------
// Mocks — must be hoisted before imports
// ---------------------------------------------------------------------------

const dbMock = vi.hoisted(() => ({
  businessSettings: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
}));

vi.mock("@/server/db", () => ({ db: dbMock }));

// Mock getStripeClient to return a mock Stripe instance
const mockGetStripeClient = vi.hoisted(() => vi.fn());

const mockStripeInstance = vi.hoisted(() => ({
  accounts: {
    create: vi.fn().mockResolvedValue({
      id: "acct_new_123",
      email: "user@test.com",
      business_profile: { name: "Test Business" },
      capabilities: { card_payments: "inactive", transfers: "inactive" },
      requirements: { currently_due: [], eventually_due: [] },
    }),
    retrieve: vi.fn().mockResolvedValue({
      id: "acct_retrieved_123",
      charges_enabled: true,
      payouts_enabled: true,
      requirements: { currently_due: [] },
      capabilities: { card_payments: "active", transfers: "active" },
      dashboard: "express",
    }),
  },
  accountLinks: {
    create: vi.fn().mockResolvedValue({
      url: "https://connect.stripe.com/onboarding/acct_link",
      expires_at: Math.floor(Date.now() / 1000) + 600,
    }),
  },
}));

vi.mock("@/server/stripe", () => ({
  getStripeClient: mockGetStripeClient,
  invalidateStripeClient: vi.fn(),
  _resetStripeCache: vi.fn(),
}));

// ---------------------------------------------------------------------------
// Imports
// ---------------------------------------------------------------------------

import {
  createConnectedAccount,
  generateOnboardingLink,
  getOnboardingStatus,
  handleAccountUpdated,
} from "@/server/stripe/onboarding";
import {
  getPlatformFeeBp,
  calculatePlatformFee,
  formatFeeDisplay,
} from "@/server/stripe/fees";
import {
  syncAccountStatus,
  checkAccountReady,
} from "@/server/stripe/account-status";

beforeEach(() => {
  // Reset all mocks to clean state
  mockGetStripeClient.mockReset();
  mockGetStripeClient.mockResolvedValue(mockStripeInstance);
  dbMock.businessSettings.findUnique.mockReset();
  dbMock.businessSettings.update.mockReset();
  // Re-resolve the mock after reset
  mockStripeInstance.accounts.create.mockReset();
  mockStripeInstance.accounts.create.mockResolvedValue({
    id: "acct_new_123",
    email: "user@test.com",
    business_profile: { name: "Test Business" },
    capabilities: { card_payments: "inactive", transfers: "inactive" },
    requirements: { currently_due: [], eventually_due: [] },
  });
  vi.mocked(mockStripeInstance).accounts.retrieve.mockResolvedValue({
    id: "acct_retrieved_123",
    charges_enabled: true,
    payouts_enabled: true,
    requirements: { currently_due: [] },
    capabilities: { card_payments: "active", transfers: "active" },
    dashboard: "express",
  } as never);
  mockStripeInstance.accountLinks.create.mockReset();
  mockStripeInstance.accountLinks.create.mockResolvedValue({
    url: "https://connect.stripe.com/onboarding/acct_link",
    expires_at: Math.floor(Date.now() / 1000) + 600,
  });
});

// ---------------------------------------------------------------------------
// createConnectedAccount
// ---------------------------------------------------------------------------

describe("createConnectedAccount", () => {
  it("creates a new connected account when none exists", async () => {
    // getStripeClient calls findUnique to check stripeEnabled+stripeAccountId
    dbMock.businessSettings.findUnique.mockResolvedValueOnce({
      stripeEnabled: true,
      stripeAccountId: null,
    });
    // createConnectedAccount calls findUnique to check for existing account
    dbMock.businessSettings.findUnique.mockResolvedValueOnce({
      stripeAccountId: null,
    });
    dbMock.businessSettings.update.mockResolvedValue({});

    const result = await createConnectedAccount("biz-1", "user@test.com", "Test Biz");

    expect(result.accountId).toBe("acct_new_123");
    expect(mockStripeInstance.accounts.create).toHaveBeenCalled();
    expect(dbMock.businessSettings.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { businessId: "biz-1" },
        data: expect.objectContaining({
          stripeAccountId: "acct_new_123",
          stripeOnboardingStatus: "pending",
          stripeEnabled: true,
        }),
      }),
    );
  });

  it("returns existing account ID without creating a new one", async () => {
    dbMock.businessSettings.findUnique.mockResolvedValueOnce({
      stripeEnabled: true,
      stripeAccountId: "acct_existing",
    });
    dbMock.businessSettings.findUnique.mockResolvedValueOnce({
      stripeAccountId: "acct_existing",
    });

    const result = await createConnectedAccount("biz-1", "user@test.com", "Test Biz");

    expect(result.accountId).toBe("acct_existing");
    expect(mockStripeInstance.accounts.create).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// generateOnboardingLink
// ---------------------------------------------------------------------------

describe("generateOnboardingLink", () => {
  it("generates an Account Link and updates status to in_progress", async () => {
    dbMock.businessSettings.findUnique.mockResolvedValue({
      stripeAccountId: "acct_123",
      stripeOnboardingStatus: "pending",
    });
    dbMock.businessSettings.update.mockResolvedValue({});

    const result = await generateOnboardingLink(
      "biz-1",
      "https://example.com/return",
      "https://example.com/refresh",
    );

    expect(result.accountId).toBe("acct_123");
    expect(result.url).toContain("connect.stripe.com");
    expect(result.expiresAt).toBeInstanceOf(Date);
    expect(mockStripeInstance.accountLinks.create).toHaveBeenCalled();
    expect(dbMock.businessSettings.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { businessId: "biz-1" },
        data: { stripeOnboardingStatus: "in_progress" },
      }),
    );
  });

  it("does not update status if already in_progress", async () => {
    dbMock.businessSettings.findUnique.mockResolvedValue({
      stripeAccountId: "acct_123",
      stripeOnboardingStatus: "in_progress",
    });

    await generateOnboardingLink(
      "biz-1",
      "https://example.com/return",
      "https://example.com/refresh",
    );

    expect(dbMock.businessSettings.update).not.toHaveBeenCalled();
  });

  it("throws when no connected account exists", async () => {
    dbMock.businessSettings.findUnique.mockResolvedValue({
      stripeAccountId: null,
    });

    await expect(
      generateOnboardingLink("biz-1", "https://example.com/return", "https://example.com/refresh"),
    ).rejects.toThrow("No connected account found");
  });
});

// ---------------------------------------------------------------------------
// getOnboardingStatus
// ---------------------------------------------------------------------------

describe("getOnboardingStatus", () => {
  it("returns pending when no account exists", async () => {
    dbMock.businessSettings.findUnique.mockResolvedValue({
      stripeAccountId: null,
      stripeOnboardingStatus: null,
      stripeChargesEnabled: false,
      stripePayoutsEnabled: false,
    });

    const result = await getOnboardingStatus("biz-1");

    expect(result.status).toBe("pending");
    expect(result.accountId).toBeNull();
    expect(result.chargesEnabled).toBe(false);
    expect(result.requirements).toEqual([]);
  });

  it("returns current status from DB", async () => {
    dbMock.businessSettings.findUnique.mockResolvedValue({
      stripeAccountId: "acct_123",
      stripeOnboardingStatus: "active",
      stripeChargesEnabled: true,
      stripePayoutsEnabled: true,
    });

    const result = await getOnboardingStatus("biz-1");

    expect(result.status).toBe("active");
    expect(result.accountId).toBe("acct_123");
    expect(result.chargesEnabled).toBe(true);
    expect(result.payoutsEnabled).toBe(true);
  });

  it("fetches requirements from Stripe when restricted", async () => {
    dbMock.businessSettings.findUnique.mockResolvedValue({
      stripeAccountId: "acct_123",
      stripeOnboardingStatus: "restricted",
      stripeChargesEnabled: false,
      stripePayoutsEnabled: false,
    });

  mockStripeInstance.accounts.retrieve.mockReset();
  mockStripeInstance.accounts.retrieve.mockResolvedValue({
      id: "acct_123",
      charges_enabled: false,
      payouts_enabled: false,
      requirements: { currently_due: ["individual.verification.document"] },
      capabilities: { card_payments: "inactive", transfers: "inactive" },
    } as never);

    const result = await getOnboardingStatus("biz-1");

    expect(result.status).toBe("restricted");
    expect(result.requirements).toContain("individual.verification.document");
  });
});

// ---------------------------------------------------------------------------
// handleAccountUpdated
// ---------------------------------------------------------------------------

describe("handleAccountUpdated", () => {
  it("sets status to active when charges and payouts are enabled", async () => {
    dbMock.businessSettings.update.mockResolvedValue({});

    const result = await handleAccountUpdated("biz-1", {
      id: "acct_123",
      charges_enabled: true,
      payouts_enabled: true,
      requirements: {},
    } as never);

    expect(result.status).toBe("active");
    expect(result.message).toContain("active");
    expect(dbMock.businessSettings.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          stripeOnboardingStatus: "active",
          stripeChargesEnabled: true,
          stripePayoutsEnabled: true,
        }),
      }),
    );
  });

  it("sets status to restricted when currently_due requirements exist", async () => {
    dbMock.businessSettings.update.mockResolvedValue({});

    const result = await handleAccountUpdated("biz-1", {
      id: "acct_123",
      charges_enabled: false,
      payouts_enabled: false,
      requirements: {
        currently_due: ["individual.verification.document"],
        disabled_reason: null,
      },
    } as never);

    expect(result.status).toBe("restricted");
    expect(result.message).toContain("1 requirements");
  });

  it("sets status to disabled when disabled_reason is set", async () => {
    dbMock.businessSettings.update.mockResolvedValue({});

    const result = await handleAccountUpdated("biz-1", {
      id: "acct_123",
      charges_enabled: false,
      payouts_enabled: false,
      requirements: {
        disabled_reason: "under_review",
        currently_due: ["individual.verification.document"],
      },
    } as never);

    expect(result.status).toBe("disabled");
  });

  it("sets status to in_progress when no requirements and not yet enabled", async () => {
    dbMock.businessSettings.update.mockResolvedValue({});

    const result = await handleAccountUpdated("biz-1", {
      id: "acct_123",
      charges_enabled: false,
      payouts_enabled: false,
      requirements: {
        eventually_due: ["individual.verification.document"],
        currently_due: [],
        disabled_reason: null,
      },
    } as never);

    expect(result.status).toBe("in_progress");
  });
});

// ---------------------------------------------------------------------------
// syncAccountStatus
// ---------------------------------------------------------------------------

describe("syncAccountStatus", () => {
  it("returns null when no connected account exists", async () => {
    dbMock.businessSettings.findUnique.mockResolvedValue({
      stripeAccountId: null,
    });

    const result = await syncAccountStatus("biz-1");
    expect(result).toBeNull();
  });

  it("syncs status from Stripe API", async () => {
    dbMock.businessSettings.findUnique.mockResolvedValue({
      stripeAccountId: "acct_123",
    });
    dbMock.businessSettings.update.mockResolvedValue({});

    const result = await syncAccountStatus("biz-1");

    expect(result).not.toBeNull();
    expect(result!.accountId).toBe("acct_123");
    expect(result!.chargesEnabled).toBe(true);
    expect(result!.onboardingStatus).toBe("active");
  });
});

// ---------------------------------------------------------------------------
// checkAccountReady
// ---------------------------------------------------------------------------

describe("checkAccountReady", () => {
  it("returns false when stripe is not enabled", async () => {
    dbMock.businessSettings.findUnique.mockResolvedValue({
      stripeEnabled: false,
      stripeAccountId: null,
      stripeChargesEnabled: false,
      stripeOnboardingStatus: null,
    });

    const result = await checkAccountReady("biz-1");
    expect(result).toBe(false);
  });

  it("returns false when onboarding is not active", async () => {
    dbMock.businessSettings.findUnique.mockResolvedValue({
      stripeEnabled: true,
      stripeAccountId: "acct_123",
      stripeChargesEnabled: false,
      stripeOnboardingStatus: "in_progress",
    });

    const result = await checkAccountReady("biz-1");
    expect(result).toBe(false);
  });

  it("returns true when all conditions are met", async () => {
    dbMock.businessSettings.findUnique.mockResolvedValue({
      stripeEnabled: true,
      stripeAccountId: "acct_123",
      stripeChargesEnabled: true,
      stripeOnboardingStatus: "active",
    });

    const result = await checkAccountReady("biz-1");
    expect(result).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// getPlatformFeeBp
// ---------------------------------------------------------------------------

describe("getPlatformFeeBp", () => {
  it("returns 0 when no fee is configured", async () => {
    dbMock.businessSettings.findUnique.mockResolvedValue({
      stripePlatformFeeBp: 0,
    });

    const result = await getPlatformFeeBp("biz-1");
    expect(result).toBe(0);
  });

  it("returns the configured fee in basis points", async () => {
    dbMock.businessSettings.findUnique.mockResolvedValue({
      stripePlatformFeeBp: 150,
    });

    const result = await getPlatformFeeBp("biz-1");
    expect(result).toBe(150);
  });
});

// ---------------------------------------------------------------------------
// calculatePlatformFee
// ---------------------------------------------------------------------------

describe("calculatePlatformFee", () => {
  it("returns 0 when feeBp is 0", () => {
    expect(calculatePlatformFee(10000, 0)).toBe(0);
  });

  it("returns 0 when amountPence is 0", () => {
    expect(calculatePlatformFee(0, 150)).toBe(0);
  });

  it("calculates 1.5% fee correctly", () => {
    expect(calculatePlatformFee(10000, 150)).toBe(150);
  });

  it("calculates 2% fee correctly", () => {
    expect(calculatePlatformFee(5000, 200)).toBe(100);
  });

  it("floors fractional pence", () => {
    expect(calculatePlatformFee(101, 150)).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// formatFeeDisplay
// ---------------------------------------------------------------------------

describe("formatFeeDisplay", () => {
  it("returns 'No fee' for 0", () => {
    expect(formatFeeDisplay(0)).toBe("No fee");
  });

  it("formats 100bp as '1%'", () => {
    expect(formatFeeDisplay(100)).toBe("1%");
  });

  it("formats 150bp as '1.5%'", () => {
    expect(formatFeeDisplay(150)).toBe("1.5%");
  });

  it("formats 200bp as '2%'", () => {
    expect(formatFeeDisplay(200)).toBe("2%");
  });

  it("formats negative as 'No fee'", () => {
    expect(formatFeeDisplay(-50)).toBe("No fee");
  });
});
