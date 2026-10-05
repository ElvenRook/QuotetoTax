/**
 * Phase C.1 rework — manual period batch push (src/server/xero-batch.ts).
 *
 * Coverage (mocked DB + mocked per-record pushers, no network):
 *   1. Period resolution — YEAR uses the fixed 6 Apr → 5 Apr helpers; QUARTER
 *      reads the business's TaxQuarter row and 404s when it is missing.
 *   2. Pre-flight — push disabled / incomplete account mapping → ApiError 409.
 *   3. Serialization — progress %, ISO dates, errors JSON (bad JSON → []).
 *   4. Job queries — latest/active scoped to the exact period + tenant.
 *   5. runPushJob — dependency order, per-item failure isolation, counters,
 *      flag-off refusal, double-delivery guard, half-open date range filters.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/log", () => ({ log: () => {} }));
vi.mock("@/server/tax-quarters", () => ({
  taxYearStart: (taxYear: number) => new Date(taxYear - 1, 3, 6),
  taxYearEnd: (taxYear: number) => new Date(taxYear, 3, 5),
}));

interface JobRow {
  id: string;
  businessId: string;
  userId: string;
  provider: string;
  scope: string;
  taxYear: number;
  quarter: number | null;
  startDate: Date;
  endDate: Date;
  status: string;
  totalItems: number;
  processedItems: number;
  pushedCount: number;
  failedCount: number;
  skippedCount: number;
  errorsJson: string | null;
  errorMessage: string | null;
  createdAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
}

const store = vi.hoisted(() => ({
  jobs: new Map<string, JobRow>(),
  updates: [] as Array<{ id: string; data: Record<string, unknown> }>,
  createCount: 0,
  quarter: null as { startDate: Date; endDate: Date } | null,
  taxQuarterArgs: null as Record<string, unknown> | null,
  findFirstArgs: [] as Array<Record<string, unknown>>,
  period: {
    invoices: [] as Array<Record<string, unknown>>,
    payments: [] as Array<Record<string, unknown>>,
    bills: [] as Array<Record<string, unknown>>,
    expenses: [] as Array<Record<string, unknown>>,
    mileage: [] as Array<Record<string, unknown>>,
    clients: [] as Array<Record<string, unknown>>,
    suppliers: [] as Array<Record<string, unknown>>,
  },
  findManyArgs: [] as Array<{ table: string; args: Record<string, unknown> }>,
}));

// Pusher call log — filled by the mock implementations re-installed in
// beforeEach (restoreMocks wipes factory implementations between tests).
const rec = vi.hoisted(() => ({ order: [] as string[] }));

vi.mock("@/server/db", () => {
  const matches = (row: JobRow, where: Record<string, unknown>): boolean => {
    for (const [key, value] of Object.entries(where)) {
      if (key === "status") {
        const cond = value as { in?: string[] };
        if (Array.isArray(cond.in) && !cond.in.includes(row.status)) return false;
        continue;
      }
      const expected = value as unknown;
      const actual = (row as unknown as Record<string, unknown>)[key];
      if (expected instanceof Date && actual instanceof Date) {
        if (expected.getTime() !== actual.getTime()) return false;
      } else if (actual !== expected) return false;
    }
    return true;
  };

  return {
    db: {
      taxQuarter: {
        findFirst: async ({ where }: { where: Record<string, unknown> }) => {
          store.taxQuarterArgs = where;
          return store.quarter;
        },
      },
      pushJob: {
        findUnique: async ({ where }: { where: { id: string } }) => {
          const row = store.jobs.get(where.id);
          return row ? { ...row } : null;
        },
        findFirst: async ({ where, orderBy }: { where: Record<string, unknown>; orderBy?: Record<string, unknown> }) => {
          store.findFirstArgs.push(where);
          const rows = [...store.jobs.values()].filter((r) => matches(r, where));
          if (orderBy?.createdAt === "desc") rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
          return rows.length > 0 ? { ...rows[0] } : null;
        },
        create: async ({ data }: { data: Omit<JobRow, "id" | "createdAt" | "status" | "totalItems" | "processedItems" | "pushedCount" | "failedCount" | "skippedCount" | "errorsJson" | "errorMessage" | "startedAt" | "finishedAt"> }) => {
          store.createCount += 1;
          const id = `job-${store.createCount}`;
          const row: JobRow = {
            id,
            status: "pending",
            totalItems: 0,
            processedItems: 0,
            pushedCount: 0,
            failedCount: 0,
            skippedCount: 0,
            errorsJson: null,
            errorMessage: null,
            startedAt: null,
            finishedAt: null,
            createdAt: new Date(2026, 9, 4, 12, 0, 0),
            ...data,
          } as JobRow;
          store.jobs.set(id, row);
          return { ...row };
        },
        update: async ({ where, data }: { where: { id: string }; data: Partial<JobRow> }) => {
          const row = store.jobs.get(where.id);
          if (!row) throw new Error(`update on missing job ${where.id}`);
          Object.assign(row, data);
          store.updates.push({ id: where.id, data: data as Record<string, unknown> });
          return { ...row };
        },
      },
      invoice: {
        findMany: async (args: Record<string, unknown>) => {
          store.findManyArgs.push({ table: "invoice", args });
          return store.period.invoices;
        },
      },
      invoicePayment: {
        findMany: async (args: Record<string, unknown>) => {
          store.findManyArgs.push({ table: "invoicePayment", args });
          return store.period.payments;
        },
      },
      supplierBill: {
        findMany: async (args: Record<string, unknown>) => {
          store.findManyArgs.push({ table: "supplierBill", args });
          return store.period.bills;
        },
      },
      businessExpense: {
        findMany: async (args: Record<string, unknown>) => {
          store.findManyArgs.push({ table: "businessExpense", args });
          return store.period.expenses;
        },
      },
      mileageLog: {
        findMany: async (args: Record<string, unknown>) => {
          store.findManyArgs.push({ table: "mileageLog", args });
          return store.period.mileage;
        },
      },
      client: {
        findMany: async (args: Record<string, unknown>) => {
          store.findManyArgs.push({ table: "client", args });
          return store.period.clients;
        },
      },
      supplier: {
        findMany: async (args: Record<string, unknown>) => {
          store.findManyArgs.push({ table: "supplier", args });
          return store.period.suppliers;
        },
      },
    },
  };
});

vi.mock("@/server/xero-push", () => ({
  isXeroPushEnabled: vi.fn(),
  getXeroAccountMapping: vi.fn(),
  missingAccountCodes: vi.fn(),
  pushClient: vi.fn(),
  pushInvoice: vi.fn(),
  pushPayment: vi.fn(),
  pushSupplier: vi.fn(),
  pushSupplierBill: vi.fn(),
  pushExpense: vi.fn(),
  pushMileage: vi.fn(),
}));

import { ApiError } from "@/server/errors";
import type { XeroPushOutcome } from "@/server/xero-push";
import {
  isXeroPushEnabled,
  getXeroAccountMapping,
  missingAccountCodes,
  pushClient,
  pushInvoice,
  pushPayment,
  pushSupplier,
  pushSupplierBill,
  pushExpense,
  pushMileage,
} from "@/server/xero-push";
import {
  resolvePushPeriod,
  assertPushReady,
  findLatestPushJob,
  findActivePushJob,
  createPushJob,
  serializePushJob,
  runPushJob,
} from "@/server/xero-batch";

const BIZ = "biz-1";
const USER = "user-1";
const STATE_STAMP = "2026-10-04T12:00:00.000Z";
const SYNCED = (): XeroPushOutcome => ({
  pushed: true,
  state: {
    status: "SYNCED",
    remoteId: "remote-1",
    lastError: null,
    lastPushedAt: STATE_STAMP,
    updatedAt: STATE_STAMP,
  },
});
const ERRORED = (error: string): XeroPushOutcome => ({
  pushed: true,
  state: { status: "ERROR", remoteId: null, lastError: error, lastPushedAt: null, updatedAt: STATE_STAMP },
});
const DEFAULT_MAPPING = {
  salesAccountCode: "200",
  defaultPurchasesAccountCode: "429",
  defaultBankAccountCode: "090",
  mileageAccountCode: "449",
  hmrcCategoryOverrides: {},
};

function seedJob(overrides: Partial<JobRow> = {}): JobRow {
  const id = overrides.id ?? "job-1";
  const row: JobRow = {
    id,
    businessId: BIZ,
    userId: USER,
    provider: "xero",
    scope: "YEAR",
    taxYear: 2026,
    quarter: null,
    startDate: new Date(2025, 3, 6),
    endDate: new Date(2026, 3, 5),
    status: "pending",
    totalItems: 0,
    processedItems: 0,
    pushedCount: 0,
    failedCount: 0,
    skippedCount: 0,
    errorsJson: null,
    errorMessage: null,
    startedAt: null,
    finishedAt: null,
    createdAt: new Date(2026, 9, 4, 12, 0, 0),
    ...overrides,
  };
  store.jobs.set(id, row);
  return row;
}

function updateFor(statusField: string): Record<string, unknown> | undefined {
  return store.updates.map((u) => u.data).find((d) => statusField in d);
}

beforeEach(() => {
  store.jobs.clear();
  store.updates.length = 0;
  store.createCount = 0;
  store.quarter = null;
  store.taxQuarterArgs = null;
  store.findFirstArgs.length = 0;
  store.findManyArgs.length = 0;
  for (const key of Object.keys(store.period) as Array<keyof typeof store.period>) {
    store.period[key].length = 0;
  }
  rec.order.length = 0;

  // restoreMocks clears factory implementations — reinstall every dependency.
  vi.mocked(isXeroPushEnabled).mockResolvedValue(true);
  vi.mocked(getXeroAccountMapping).mockResolvedValue({ ...DEFAULT_MAPPING });
  vi.mocked(missingAccountCodes).mockReturnValue([]);
  vi.mocked(pushClient).mockImplementation(async (_b: string, id: string) => {
    rec.order.push(`client:${id}`);
    return SYNCED();
  });
  vi.mocked(pushSupplier).mockImplementation(async (_b: string, id: string) => {
    rec.order.push(`supplier:${id}`);
    return SYNCED();
  });
  vi.mocked(pushInvoice).mockImplementation(async (_b: string, id: string) => {
    rec.order.push(`invoice:${id}`);
    return SYNCED();
  });
  vi.mocked(pushPayment).mockImplementation(async (_b: string, id: string) => {
    rec.order.push(`payment:${id}`);
    return SYNCED();
  });
  vi.mocked(pushSupplierBill).mockImplementation(async (_b: string, id: string) => {
    rec.order.push(`bill:${id}`);
    return SYNCED();
  });
  vi.mocked(pushExpense).mockImplementation(async (_b: string, id: string) => {
    rec.order.push(`expense:${id}`);
    return SYNCED();
  });
  vi.mocked(pushMileage).mockImplementation(async (_b: string, id: string) => {
    rec.order.push(`mileage:${id}`);
    return SYNCED();
  });
});

// ---------------------------------------------------------------------------
// 1. resolvePushPeriod
// ---------------------------------------------------------------------------

describe("resolvePushPeriod", () => {
  it("YEAR uses the fixed UK tax-year bounds (6 Apr → 5 Apr)", async () => {
    const period = await resolvePushPeriod(BIZ, { scope: "YEAR", taxYear: 2026 });
    expect(period.startDate).toEqual(new Date(2025, 3, 6));
    expect(period.endDate).toEqual(new Date(2026, 3, 5));
    expect(store.taxQuarterArgs).toBeNull(); // no DB read for YEAR
  });

  it("QUARTER reads the business's TaxQuarter row", async () => {
    store.quarter = { startDate: new Date(2025, 6, 6), endDate: new Date(2025, 9, 5) };
    const period = await resolvePushPeriod(BIZ, { scope: "QUARTER", taxYear: 2026, quarter: 2 });
    expect(period).toEqual(store.quarter);
    expect(store.taxQuarterArgs).toMatchObject({ businessId: BIZ, taxYear: 2026, quarter: 2 });
  });

  it("QUARTER 404s when no TaxQuarter row exists", async () => {
    store.quarter = null;
    const err = await resolvePushPeriod(BIZ, { scope: "QUARTER", taxYear: 2026, quarter: 3 }).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(404);
    expect((err as ApiError).message).toBe("Tax quarter not found");
  });
});

// ---------------------------------------------------------------------------
// 2. assertPushReady
// ---------------------------------------------------------------------------

describe("assertPushReady", () => {
  it("409s when the push flag is off or Xero is disconnected", async () => {
    vi.mocked(isXeroPushEnabled).mockResolvedValue(false);
    const err = await assertPushReady(BIZ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(409);
    expect((err as ApiError).message).toContain("Settings → Integrations");
    expect(getXeroAccountMapping).not.toHaveBeenCalled();
  });

  it("409s listing the missing account codes", async () => {
    vi.mocked(missingAccountCodes).mockReturnValue(["sales account code", "mileage account code"]);
    const err = await assertPushReady(BIZ).catch((e: unknown) => e);
    expect((err as ApiError).status).toBe(409);
    expect((err as ApiError).message).toContain(
      "sales account code, mileage account code",
    );
    expect(getXeroAccountMapping).toHaveBeenCalledWith(BIZ);
  });

  it("passes when enabled with a complete mapping", async () => {
    await expect(assertPushReady(BIZ)).resolves.toBeUndefined();
    expect(missingAccountCodes).toHaveBeenCalledWith(expect.objectContaining({ salesAccountCode: "200" }));
  });
});

// ---------------------------------------------------------------------------
// 3. serializePushJob
// ---------------------------------------------------------------------------

describe("serializePushJob", () => {
  const base = {
    id: "job-1",
    scope: "QUARTER",
    taxYear: 2026,
    quarter: 2,
    startDate: new Date(2025, 6, 6),
    endDate: new Date(2025, 9, 5),
    totalItems: 4,
    processedItems: 1,
    pushedCount: 1,
    failedCount: 0,
    skippedCount: 0,
    errorsJson: null as string | null,
    errorMessage: null as string | null,
    createdAt: new Date(2026, 9, 4, 12, 0, 0),
    startedAt: new Date(2026, 9, 4, 12, 0, 1) as Date | null,
    finishedAt: null as Date | null,
  };

  it("computes progress % and ISO dates", () => {
    const out = serializePushJob({ ...base, status: "processing" });
    expect(out).toMatchObject({
      id: "job-1",
      status: "processing",
      scope: "QUARTER",
      taxYear: 2026,
      quarter: 2,
      progress: 25,
      startDate: new Date(2025, 6, 6).toISOString(),
      endDate: new Date(2025, 9, 5).toISOString(),
      startedAt: new Date(2026, 9, 4, 12, 0, 1).toISOString(),
      finishedAt: null,
    });
  });

  it("handles the zero-total edge cases (pending → 0, otherwise → 100)", () => {
    expect(serializePushJob({ ...base, totalItems: 0, processedItems: 0, status: "pending" }).progress).toBe(0);
    expect(serializePushJob({ ...base, totalItems: 0, processedItems: 0, status: "failed" }).progress).toBe(100);
  });

  it("parses errors JSON and tolerates corrupt payloads", () => {
    const errors = [
      { entity: "invoice", localId: "inv-1", label: "INV-1", error: "boom" },
    ];
    const parsed = serializePushJob({ ...base, status: "completed_with_errors", errorsJson: JSON.stringify(errors) });
    expect(parsed.errors).toEqual(errors);

    expect(serializePushJob({ ...base, status: "failed", errorsJson: "{not json" }).errors).toEqual([]);
    expect(serializePushJob({ ...base, status: "failed", errorsJson: '{"a":1}' }).errors).toEqual([]);
    expect(serializePushJob({ ...base, status: "failed", errorsJson: null }).errors).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 4. Job queries — exact-period + tenant scoping
// ---------------------------------------------------------------------------

describe("job queries", () => {
  const period = { startDate: new Date(2025, 3, 6), endDate: new Date(2026, 3, 5) };

  it("findActivePushJob only matches pending/processing rows for this exact period", async () => {
    seedJob({ id: "job-done", status: "completed" });
    expect(await findActivePushJob(BIZ, { scope: "YEAR", taxYear: 2026 }, period.startDate, period.endDate)).toBeNull();

    seedJob({ id: "job-live", status: "processing" });
    const active = await findActivePushJob(BIZ, { scope: "YEAR", taxYear: 2026 }, period.startDate, period.endDate);
    expect(active?.id).toBe("job-live");
    expect(store.findFirstArgs.at(-1)).toMatchObject({
      businessId: BIZ,
      provider: "xero",
      scope: "YEAR",
      taxYear: 2026,
      quarter: null,
      startDate: period.startDate,
      endDate: period.endDate,
      status: { in: ["pending", "processing"] },
    });
  });

  it("scopes QUARTER jobs to the quarter number and tenant", async () => {
    const q = { startDate: new Date(2025, 6, 6), endDate: new Date(2025, 9, 5) };
    seedJob({ id: "other-biz", businessId: "biz-2", status: "processing" });
    seedJob({ id: "other-q", scope: "QUARTER", quarter: 4, status: "processing" });

    expect(
      await findActivePushJob(BIZ, { scope: "QUARTER", taxYear: 2026, quarter: 2 }, q.startDate, q.endDate),
    ).toBeNull();

    seedJob({ id: "q2", scope: "QUARTER", quarter: 2, startDate: q.startDate, endDate: q.endDate, status: "pending" });
    expect(
      await findActivePushJob(BIZ, { scope: "QUARTER", taxYear: 2026, quarter: 2 }, q.startDate, q.endDate),
    )?.toMatchObject({ id: "q2" });
  });

  it("findLatestPushJob returns the newest row for the period (any status)", async () => {
    seedJob({ id: "old", createdAt: new Date(2026, 9, 1) });
    seedJob({ id: "new", createdAt: new Date(2026, 9, 3), status: "completed" });
    const latest = await findLatestPushJob(
      BIZ,
      { scope: "YEAR", taxYear: 2026 },
      period.startDate,
      period.endDate,
    );
    expect(latest?.id).toBe("new");
  });
});

// ---------------------------------------------------------------------------
// 5. runPushJob
// ---------------------------------------------------------------------------

describe("runPushJob", () => {
  it("returns silently for an unknown job id", async () => {
    await expect(runPushJob("nope")).resolves.toBeUndefined();
    expect(store.updates).toHaveLength(0);
  });

  it("never re-runs a completed job (pg-boss double delivery)", async () => {
    seedJob({ id: "job-done", status: "completed" });
    await runPushJob("job-done");
    expect(store.updates).toHaveLength(0);
    expect(rec.order).toHaveLength(0);
  });

  it("refuses cleanly when the flag was turned off after the job was created", async () => {
    seedJob();
    vi.mocked(isXeroPushEnabled).mockResolvedValue(false);

    await runPushJob("job-1");
    const job = store.jobs.get("job-1")!;
    expect(job.status).toBe("failed");
    expect(job.errorMessage).toContain("disabled before the batch started");
    expect(rec.order).toHaveLength(0);
    expect(store.findManyArgs).toHaveLength(0); // loader never ran
  });

  it("pushes contacts before documents, then payments/bills/expenses/mileage, and completes", async () => {
    store.period.invoices = [
      { id: "inv-1", invoiceNumber: "INV-1", clientId: "cli-1", billToName: null },
      { id: "inv-2", invoiceNumber: "INV-2", clientId: null, billToName: "Bob" },
    ];
    store.period.clients = [{ id: "cli-1", name: "Acme" }];
    store.period.suppliers = [{ id: "sup-1", name: "Tools" }];
    store.period.payments = [{ id: "pay-1", paymentRef: "BACS" }];
    store.period.bills = [{ id: "bill-1", billNumber: "BILL-1", supplierId: "sup-1" }];
    store.period.expenses = [{ id: "exp-1", description: "Parking" }];
    store.period.mileage = [{ id: "mlg-1", distanceMiles: 12 }];
    seedJob();

    await runPushJob("job-1");

    expect(rec.order).toEqual([
      "client:cli-1",
      "supplier:sup-1",
      "invoice:inv-1",
      "invoice:inv-2",
      "payment:pay-1",
      "bill:bill-1",
      "expense:exp-1",
      "mileage:mlg-1",
    ]);
    const job = store.jobs.get("job-1")!;
    expect(job.status).toBe("completed");
    expect(job.totalItems).toBe(8);
    expect(job.processedItems).toBe(8);
    expect(job.pushedCount).toBe(8);
    expect(job.failedCount).toBe(0);
    expect(job.errorsJson).toBeNull();
    expect(job.startedAt).toBeInstanceOf(Date);
    expect(job.finishedAt).toBeInstanceOf(Date);
  });

  it("queries the period half-open (start ≤ t < day after end) and skips DRAFT/VOID", async () => {
    seedJob({ startDate: new Date(2025, 6, 6), endDate: new Date(2025, 9, 5) });
    await runPushJob("job-1");

    const invoiceArgs = store.findManyArgs.find((a) => a.table === "invoice")!;
    const where = invoiceArgs.args.where as Record<string, unknown>;
    expect(where.businessId).toBe(BIZ);
    expect(where.status).toEqual({ notIn: ["DRAFT", "VOID"] });
    expect(where.issuedAt).toEqual({ gte: new Date(2025, 6, 6), lt: new Date(2025, 9, 6) });

    const billArgs = store.findManyArgs.find((a) => a.table === "supplierBill")!;
    expect((billArgs.args.where as Record<string, unknown>).status).toEqual({ not: "DRAFT" });
    // Contacts are only fetched when documents reference them.
    expect(store.findManyArgs.some((a) => a.table === "client")).toBe(false);
    expect(store.findManyArgs.some((a) => a.table === "supplier")).toBe(false);
  });

  it("dedupes referenced contacts and fetches them once", async () => {
    store.period.invoices = [
      { id: "inv-1", invoiceNumber: "INV-1", clientId: "cli-1", billToName: null },
      { id: "inv-2", invoiceNumber: "INV-2", clientId: "cli-1", billToName: null },
    ];
    store.period.clients = [{ id: "cli-1", name: "Acme" }];
    seedJob();

    await runPushJob("job-1");

    const clientCalls = store.findManyArgs.filter((a) => a.table === "client");
    expect(clientCalls).toHaveLength(1);
    const where = clientCalls[0].args.where as Record<string, unknown>;
    expect(where.id).toEqual({ in: ["cli-1"] });
    expect(where.deletedAt).toBeNull();
    expect(rec.order).toEqual(["client:cli-1", "invoice:inv-1", "invoice:inv-2"]);
  });

  it("isolates a failing record: the rest still push, job ends completed_with_errors", async () => {
    store.period.invoices = [
      { id: "inv-1", invoiceNumber: "INV-1", clientId: null, billToName: "A" },
      { id: "inv-2", invoiceNumber: "INV-2", clientId: null, billToName: "B" },
      { id: "inv-3", invoiceNumber: "INV-3", clientId: null, billToName: "C" },
    ];
    seedJob();
    let call = 0;
    vi.mocked(pushInvoice).mockImplementation(async (_b: string, id: string) => {
      rec.order.push(`invoice:${id}`);
      call += 1;
      if (call === 1) return SYNCED();
      if (call === 2) return ERRORED("Xero API error 400: bad payload");
      throw new Error("Network down");
    });

    await runPushJob("job-1");

    expect(rec.order).toEqual(["invoice:inv-1", "invoice:inv-2", "invoice:inv-3"]);
    const job = store.jobs.get("job-1")!;
    expect(job.status).toBe("completed_with_errors");
    expect(job.totalItems).toBe(3);
    expect(job.processedItems).toBe(3);
    expect(job.pushedCount).toBe(1);
    expect(job.failedCount).toBe(2);
    const errors = JSON.parse(job.errorsJson!) as Array<Record<string, string>>;
    expect(errors).toHaveLength(2);
    expect(errors[0]).toMatchObject({ entity: "invoice", localId: "inv-2", label: "INV-2", error: "Xero API error 400: bad payload" });
    expect(errors[1]).toMatchObject({ entity: "invoice", localId: "inv-3", label: "INV-3", error: "Network down" });
  });

  it("counts NOT_CONFIGURED / idempotent no-op outcomes as skipped", async () => {
    store.period.invoices = [{ id: "inv-1", invoiceNumber: "INV-1", clientId: null, billToName: "A" }];
    seedJob();
    vi.mocked(pushInvoice).mockResolvedValue({
      pushed: false,
      state: { status: "NOT_CONFIGURED", remoteId: null, lastError: null, lastPushedAt: null, updatedAt: null },
    });

    await runPushJob("job-1");

    const job = store.jobs.get("job-1")!;
    expect(job.status).toBe("completed");
    expect(job.pushedCount).toBe(0);
    expect(job.skippedCount).toBe(1);
    expect(job.errorsJson).toBeNull();
  });

  it("caps stored errors at 100 and records an empty period as completed", async () => {
    // Empty period first.
    seedJob({ id: "job-empty" });
    await runPushJob("job-empty");
    expect(store.jobs.get("job-empty")).toMatchObject({ status: "completed", totalItems: 0 });

    // 120 failing items → only 100 stored.
    store.period.invoices = Array.from({ length: 120 }, (_, i) => ({
      id: `inv-${i}`,
      invoiceNumber: `INV-${i}`,
      clientId: null,
      billToName: "X",
    }));
    seedJob({ id: "job-many", scope: "QUARTER", quarter: 1 });
    vi.mocked(pushInvoice).mockImplementation(async (_b: string, id: string) => {
      rec.order.push(`invoice:${id}`);
      return ERRORED("always fails");
    });

    await runPushJob("job-many");
    const job = store.jobs.get("job-many")!;
    expect(job.failedCount).toBe(120);
    const errors = JSON.parse(job.errorsJson!) as unknown[];
    expect(errors).toHaveLength(100);
  });

  it("records a job-level failure when the loader itself throws", async () => {
    seedJob();
    vi.mocked(isXeroPushEnabled).mockImplementation(async () => {
      throw new Error("db unreachable");
    });

    await expect(runPushJob("job-1")).resolves.toBeUndefined();
    const job = store.jobs.get("job-1")!;
    expect(job.status).toBe("failed");
    expect(job.errorMessage).toBe("db unreachable");
  });

  it("re-running a failed job resets counters and starts over", async () => {
    store.period.invoices = [{ id: "inv-1", invoiceNumber: "INV-1", clientId: null, billToName: "A" }];
    seedJob({ status: "failed", errorMessage: "old", processedItems: 3, pushedCount: 3, errorsJson: "[{}]" });
    vi.mocked(pushInvoice).mockResolvedValue(ERRORED("boom"));

    await runPushJob("job-1");

    const job = store.jobs.get("job-1")!;
    expect(job.status).toBe("completed_with_errors");
    expect(job.processedItems).toBe(1);
    expect(job.pushedCount).toBe(0);
    expect(job.errorMessage).toBeNull(); // cleared by the processing reset
    // Reset happened before the first item was pushed.
    const resetData = store.updates[0].data;
    expect(resetData).toMatchObject({ status: "processing", processedItems: 0, errorsJson: null });
    expect(updateFor("totalItems")).toMatchObject({ totalItems: 1 });
  });

  it("createPushJob writes a pending row for the resolved period", async () => {
    const job = await createPushJob({
      businessId: BIZ,
      userId: USER,
      input: { scope: "QUARTER", taxYear: 2026, quarter: 3 },
      period: { startDate: new Date(2025, 9, 6), endDate: new Date(2026, 0, 5) },
    });
    expect(job).toMatchObject({
      businessId: BIZ,
      userId: USER,
      provider: "xero",
      scope: "QUARTER",
      taxYear: 2026,
      quarter: 3,
      status: "pending",
      startDate: new Date(2025, 9, 6),
      endDate: new Date(2026, 0, 5),
    });

    const yearJob = await createPushJob({
      businessId: BIZ,
      userId: USER,
      input: { scope: "YEAR", taxYear: 2026 },
      period: { startDate: new Date(2025, 3, 6), endDate: new Date(2026, 3, 5) },
    });
    expect(yearJob.quarter).toBeNull();
  });
});
