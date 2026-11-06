// Worker pay-rate computation integration suite.
//
// Locks the day-rate/hourly engine end-to-end: `rateUnit` round-trips through
// the DAO layer, and payment runs total qty × rate regardless of unit — the
// `hours` column holds the quantity in the shift's own unit (days for DAY,
// hours for HOUR). Runs against its own throwaway Postgres schema
// (DATABASE_URL overridden BEFORE any app module is imported).

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createPgTestDb } from "../helpers/test-db";

const testDb = createPgTestDb("worker-pay-rates");
process.env.WEBHOOK_SECRET = "worker-pay-rates-test-webhook-secret";

let db: PrismaClient;
let workers: typeof import("@/server/workers");
let businessId: string;

const PERIOD = {
  periodStart: new Date("2026-11-02T00:00:00.000Z"),
  periodEnd: new Date("2026-11-08T23:59:59.999Z"),
};

beforeAll(async () => {
  testDb.setup();

  [db, workers] = await Promise.all([
    import("@/server/db").then((m) => m.db),
    import("@/server/workers"),
  ]);

  const owner = await db.user.create({
    data: { name: "Pay Rates Owner", email: "pay-rates@worker.test", emailVerified: true },
  });
  const org = await db.organization.create({
    data: { id: "org-pay-rates", name: "Pay Rates Org", slug: "org-pay-rates" },
  });
  const business = await db.business.create({
    data: { ownerId: owner.id, organizationId: org.id, name: "Pay Rates Ltd", slug: "pay-rates-ltd" },
  });
  await db.businessSettings.create({ data: { businessId: business.id } });
  businessId = business.id;
});

afterAll(async () => {
  await db?.$disconnect();
  testDb.teardown();
});

describe("rateUnit round-trip", () => {
  it("stores the unit on create, defaults to HOUR when omitted, and resets to HOUR on explicit null", async () => {
    const worker = await workers.createWorker(businessId, {
      name: "Unit Round Trip",
      defaultRatePence: 15000,
      defaultRateUnit: "DAY",
    });

    const dayShift = await workers.createWorkerShift(businessId, worker.id, {
      date: new Date("2026-11-02T09:00:00.000Z"),
      hours: 2,
      ratePence: 15000,
      rateUnit: "DAY",
    });
    expect(dayShift.rateUnit).toBe("DAY");

    const listed = await workers.listWorkerShifts(businessId, { workerId: worker.id });
    expect(listed.map((s) => s.rateUnit)).toContain("DAY");

    const defaulted = await workers.createWorkerShift(businessId, worker.id, {
      date: new Date("2026-11-03T09:00:00.000Z"),
      hours: 1,
      ratePence: 15000,
    });
    expect(defaulted.rateUnit).toBe("HOUR");

    const reset = await workers.updateWorkerShift(businessId, dayShift.id, { rateUnit: null });
    expect(reset.rateUnit).toBe("HOUR");

    await expect(
      workers.updateWorkerShift(businessId, dayShift.id, { rateUnit: "FORTNIGHT" as never }),
    ).rejects.toMatchObject({ status: 400 });
  });
});

describe("payment run gross — unit-agnostic qty × rate", () => {
  it("totals day-rate shifts as days × day rate (not hours × rate)", async () => {
    const dave = await workers.createWorker(businessId, {
      name: "Dave Day Rate",
      defaultRatePence: 15000,
      defaultRateUnit: "DAY",
    });
    // 2 days @ £150/day = £300
    const twoDays = await workers.createWorkerShift(businessId, dave.id, {
      date: new Date("2026-11-02T09:00:00.000Z"),
      hours: 2,
      ratePence: 15000,
      rateUnit: "DAY",
    });
    // 0.5 day @ £450/day = £225 (half-day at a different rate)
    const halfDay = await workers.createWorkerShift(businessId, dave.id, {
      date: new Date("2026-11-03T09:00:00.000Z"),
      hours: 0.5,
      ratePence: 45000,
      rateUnit: "DAY",
    });

    const [payment] = await workers.createWorkerPaymentRun(businessId, {
      ...PERIOD,
      lines: [{ workerId: dave.id, shiftIds: [twoDays.id, halfDay.id] }],
    });

    expect(payment).toBeDefined();
    expect(payment!.grossPence).toBe(30_000 + 22_500); // £525.00
    expect(payment!.regime).toBe("PAYE_CASUAL"); // no UTR → casual, no CIS
    expect(payment!.netPence).toBe(payment!.grossPence);
  });

  it("keeps hourly shifts at hours × hourly rate and isolates units within one run", async () => {
    const hank = await workers.createWorker(businessId, {
      name: "Hank Hourly",
      defaultRatePence: 2000,
      defaultRateUnit: "HOUR",
    });

    const dave = await workers.createWorker(businessId, {
      name: "Dave Day Rate 2",
      defaultRatePence: 10000,
      defaultRateUnit: "DAY",
    });

    // 7.5 h @ £20/hr = £150
    const hours = await workers.createWorkerShift(businessId, hank.id, {
      date: new Date("2026-11-02T09:00:00.000Z"),
      hours: 7.5,
      ratePence: 2000,
      rateUnit: "HOUR",
    });
    // 1 day @ £100/day = £100 — same numeric "hours" field, different unit
    const day = await workers.createWorkerShift(businessId, dave.id, {
      date: new Date("2026-11-02T09:00:00.000Z"),
      hours: 1,
      ratePence: 10000,
      rateUnit: "DAY",
    });

    const payments = await workers.createWorkerPaymentRun(businessId, {
      ...PERIOD,
      lines: [
        { workerId: hank.id, shiftIds: [hours.id] },
        { workerId: dave.id, shiftIds: [day.id] },
      ],
    });

    const forHank = payments.find((p) => p.workerId === hank.id);
    const forDave = payments.find((p) => p.workerId === dave.id);
    expect(forHank?.grossPence).toBe(15_000); // £150.00
    expect(forDave?.grossPence).toBe(10_000); // £100.00
  });

  it("applies the CIS deduction to a day-rate gross", async () => {
    const cis = await workers.createWorker(businessId, {
      name: "CIS Day Worker",
      utr: "1234567890",
      defaultRatePence: 10000,
      defaultRateUnit: "DAY",
    });

    const day = await workers.createWorkerShift(businessId, cis.id, {
      date: new Date("2026-11-04T09:00:00.000Z"),
      hours: 1,
      ratePence: 10000,
      rateUnit: "DAY",
    });

    const [payment] = await workers.createWorkerPaymentRun(businessId, {
      ...PERIOD,
      lines: [{ workerId: cis.id, shiftIds: [day.id] }],
    });

    expect(payment!.regime).toBe("CIS_SUBCONTRACTOR"); // UTR on file → CIS
    expect(payment!.cisRateBp).toBe(2000); // STANDARD band
    expect(payment!.grossPence).toBe(10_000); // 1 day × £100
    expect(payment!.cisDeductionPence).toBe(2_000); // 20% floored
    expect(payment!.netPence).toBe(8_000);
  });
});
