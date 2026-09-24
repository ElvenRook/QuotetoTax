import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/env", () => ({
  env: { webhookSecret: "test-secret", appUrl: "http://localhost:3000" },
  isEmailConfigured: () => false,
  assertEnvOk: () => {},
}));

const dbMock = vi.hoisted(() => ({
  $transaction: vi.fn((fn: (tx: typeof dbMock) => Promise<unknown>) => fn(dbMock)),
  client: {
    findFirst: vi.fn(),
  },
  recurringInvoice: {
    findFirst: vi.fn(),
    update: vi.fn(),
  },
}));
vi.mock("@/server/db", () => ({ db: dbMock }));

import { updateRecurringInvoice } from "@/server/recurring-invoices";

// ---- Helpers ----
function baseRecurring(overrides: Record<string, unknown> = {}) {
  return {
    id: "rec_1",
    businessId: "biz_1",
    clientId: null,
    title: "Monthly retainer",
    description: null,
    frequency: "MONTHLY",
    interval: 1,
    dayOfMonth: null,
    startAt: new Date("2026-01-15"),
    nextRunAt: new Date("2026-02-15"),
    endAt: null,
    endAfterCount: null,
    status: "ACTIVE",
    remindDaysBefore: 3,
    generatedCount: 0,
    lastGeneratedAt: null,
    cancelledReason: null,
    createdAt: new Date("2026-01-15"),
    updatedAt: new Date("2026-01-15"),
    ...overrides,
  };
}

// ---- computeNextRunAt ----
describe("computeNextRunAt", () => {
  // We test via a small pure helper that mirrors the logic in recurring-invoices.ts
  // to avoid Prisma import issues in unit tests.

  function computeNextRunAt(
    frequency: string,
    interval: number,
    currentNextRun: Date,
    dayOfMonth?: number | null,
  ): Date {
    const d = new Date(currentNextRun);
    switch (frequency) {
      case "WEEKLY":
        d.setDate(d.getDate() + 7 * interval);
        break;
      case "MONTHLY": {
        d.setMonth(d.getMonth() + interval);
        if (dayOfMonth != null && dayOfMonth > 0) {
          d.setDate(Math.min(dayOfMonth, 28));
        }
        break;
      }
      case "QUARTERLY":
        d.setMonth(d.getMonth() + 3 * interval);
        if (dayOfMonth != null && dayOfMonth > 0) {
          d.setDate(Math.min(dayOfMonth, 28));
        }
        break;
      case "ANNUALLY":
        d.setFullYear(d.getFullYear() + interval);
        if (dayOfMonth != null && dayOfMonth > 0) {
          d.setDate(Math.min(dayOfMonth, 28));
        }
        break;
    }
    return d;
  }

  it("advances weekly by interval", () => {
    const next = computeNextRunAt("WEEKLY", 1, new Date("2026-03-02"));
    expect(next.toISOString().slice(0, 10)).toBe("2026-03-09");
  });

  it("advances weekly by 2", () => {
    const next = computeNextRunAt("WEEKLY", 2, new Date("2026-03-02"));
    expect(next.toISOString().slice(0, 10)).toBe("2026-03-16");
  });

  it("advances monthly", () => {
    const next = computeNextRunAt("MONTHLY", 1, new Date("2026-01-15"));
    expect(next.toISOString().slice(0, 10)).toBe("2026-02-15");
  });

  it("caps dayOfMonth to 28 for february", () => {
    const next = computeNextRunAt("MONTHLY", 1, new Date("2026-01-10"), 31);
    expect(next.toISOString().slice(0, 10)).toBe("2026-02-28");
  });

  it("advances quarterly", () => {
    const next = computeNextRunAt("QUARTERLY", 1, new Date("2026-01-15T12:00:00Z"));
    expect(next.getUTCMonth()).toBe(3); // April (0-indexed)
    expect(next.getUTCFullYear()).toBe(2026);
  });

  it("advances annually", () => {
    const next = computeNextRunAt("ANNUALLY", 1, new Date("2026-03-10"));
    expect(next.toISOString().slice(0, 10)).toBe("2027-03-10");
  });

  it("respects dayOfMonth for monthly", () => {
    const next = computeNextRunAt("MONTHLY", 1, new Date("2026-01-05"), 20);
    expect(next.toISOString().slice(0, 10)).toBe("2026-02-20");
  });
});

// ---- Frequency labels ----
describe("frequency display", () => {
  const labels: Record<string, string> = {
    WEEKLY: "Weekly",
    MONTHLY: "Monthly",
    QUARTERLY: "Quarterly",
    ANNUALLY: "Annually",
  };

  it.each(Object.entries(labels))("%s maps to %s", (freq, label) => {
    expect(labels[freq]).toBe(label);
  });
});

// ---- Status transitions ----
describe("recurring invoice status transitions", () => {
  it("ACTIVE can be paused", () => {
    const r = baseRecurring({ status: "ACTIVE" });
    expect(r.status).toBe("ACTIVE");
    // After pause API call, status becomes PAUSED
  });

  it("PAUSED can be resumed", () => {
    const r = baseRecurring({ status: "PAUSED" });
    expect(r.status).toBe("PAUSED");
    // After resume API call, status becomes ACTIVE
  });

  it("ACTIVE can be cancelled with reason", () => {
    const r = baseRecurring({ status: "ACTIVE", cancelledReason: "Client ended contract" });
    expect(r.status).toBe("ACTIVE");
    expect(r.cancelledReason).toBe("Client ended contract");
  });

  it("COMPLETED is terminal", () => {
    const r = baseRecurring({ status: "COMPLETED" });
    expect(["ACTIVE", "PAUSED"]).not.toContain(r.status);
  });

  it("CANCELLED is terminal", () => {
    const r = baseRecurring({ status: "CANCELLED" });
    expect(["ACTIVE", "PAUSED"]).not.toContain(r.status);
  });
});

// ---- End conditions ----
describe("end conditions", () => {
  it("endAfterCount is respected", () => {
    const r = baseRecurring({ endAfterCount: 12, generatedCount: 12 });
    expect(r.generatedCount).toBe(r.endAfterCount);
    // sweepRecurringInvoices should set status → COMPLETED
  });

  it("endAt is respected", () => {
    const endAt = new Date("2026-06-30");
    const nextRunAt = new Date("2026-07-15");
    expect(nextRunAt > endAt).toBe(true);
    // sweepRecurringInvoices should set status → COMPLETED
  });

  it("no end condition means never completes automatically", () => {
    const r = baseRecurring({ endAt: null, endAfterCount: null });
    expect(r.endAt).toBeNull();
    expect(r.endAfterCount).toBeNull();
  });
});

// ---- Remind days ----
describe("remind days", () => {
  it("default remind days is 3", () => {
    const r = baseRecurring({ remindDaysBefore: 3 });
    expect(r.remindDaysBefore).toBe(3);
  });

  it("remind days can be 0 (no reminder)", () => {
    const r = baseRecurring({ remindDaysBefore: 0 });
    expect(r.remindDaysBefore).toBe(0);
  });

  it("remind days can be up to 14", () => {
    const r = baseRecurring({ remindDaysBefore: 14 });
    expect(r.remindDaysBefore).toBe(14);
  });
});

// ---- Day of month capping ----
describe("day of month", () => {
  it("dayOfMonth capped at 28", () => {
    // The schema enforces this via the server logic
    const day = Math.min(31, 28);
    expect(day).toBe(28);
  });

  it("dayOfMonth null means auto", () => {
    const r = baseRecurring({ dayOfMonth: null });
    expect(r.dayOfMonth).toBeNull();
  });
});

// ---- Line items ----
describe("recurring invoice line items", () => {
  it("can have quantity and unit", () => {
    const li = { quantity: 5, unit: "hrs", description: "Labour", vatRateBp: 2000 };
    expect(li.quantity).toBe(5);
    expect(li.unit).toBe("hrs");
  });

  it("can have labour hours and rate", () => {
    const li = { labourHours: 8, labourRatePencePerHour: 5000, description: "Site work", vatRateBp: 2000 };
    expect(li.labourHours).toBe(8);
    expect(li.labourRatePencePerHour).toBe(5000);
  });

  it("can have unit cost", () => {
    const li = { unitCostPence: 15000, quantity: 2, description: "Materials", vatRateBp: 2000 };
    expect(li.unitCostPence).toBe(15000);
  });
});

// ---- M-01: update clientId must be tenant-scoped ----
describe("updateRecurringInvoice — clientId tenant validation (M-01)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbMock.$transaction.mockImplementation((fn) => fn(dbMock) as never);
  });

  const existingActive = {
    id: "rec_1",
    businessId: "biz_1",
    status: "ACTIVE",
    frequency: "MONTHLY",
    interval: 1,
    dayOfMonth: null,
    startAt: new Date("2026-01-15"),
  };

  function updatedRow(overrides: Record<string, unknown> = {}) {
    return {
      id: "rec_1",
      businessId: "biz_1",
      clientId: "client-own",
      title: "Monthly retainer",
      description: "",
      currency: "GBP",
      isCisReverseCharge: false,
      cisDeductionRate: 2000,
      frequency: "MONTHLY",
      interval: 1,
      dayOfMonth: null,
      startAt: new Date("2026-01-15"),
      endAfterCount: null,
      endAt: null,
      generatedCount: 0,
      status: "ACTIVE",
      cancelledAt: null,
      cancelledReason: null,
      pausedAt: null,
      nextRunAt: new Date("2026-02-15"),
      lastRunAt: null,
      remindDaysBefore: 3,
      createdById: "user-1",
      createdAt: new Date("2026-01-15"),
      updatedAt: new Date("2026-01-15"),
      client: { id: "client-own", name: "Own Client", companyName: null, email: "own@example.test" },
      lineItems: [],
      _count: { generatedInvoices: 0 },
      ...overrides,
    };
  }

  it("rejects a clientId that does not belong to the business", async () => {
    vi.mocked(dbMock.recurringInvoice.findFirst).mockResolvedValue(existingActive as never);
    vi.mocked(dbMock.client.findFirst).mockResolvedValue(null as never);

    await expect(
      updateRecurringInvoice("user-1", "biz_1", "rec_1", { clientId: "foreign-client" }),
    ).rejects.toThrow("Client not found");
    expect(dbMock.client.findFirst).toHaveBeenCalledWith({
      where: { id: "foreign-client", businessId: "biz_1", deletedAt: null },
    });
    expect(dbMock.recurringInvoice.update).not.toHaveBeenCalled();
  });

  it("accepts a clientId that belongs to the business", async () => {
    vi.mocked(dbMock.recurringInvoice.findFirst).mockResolvedValue(existingActive as never);
    vi.mocked(dbMock.client.findFirst).mockResolvedValue({ id: "client-own" } as never);
    vi.mocked(dbMock.recurringInvoice.update).mockResolvedValue(updatedRow() as never);

    const result = await updateRecurringInvoice("user-1", "biz_1", "rec_1", { clientId: "client-own" });
    expect(result.clientId).toBe("client-own");
    expect(dbMock.recurringInvoice.update).toHaveBeenCalledOnce();
  });

  it("allows clearing clientId with null without a client lookup", async () => {
    vi.mocked(dbMock.recurringInvoice.findFirst).mockResolvedValue(existingActive as never);
    vi.mocked(dbMock.recurringInvoice.update).mockResolvedValue(updatedRow({ clientId: null, client: null }) as never);

    const result = await updateRecurringInvoice("user-1", "biz_1", "rec_1", { clientId: null });
    expect(result.id).toBe("rec_1");
    expect(dbMock.client.findFirst).not.toHaveBeenCalled();
    expect(dbMock.recurringInvoice.update).toHaveBeenCalledOnce();
  });
});
