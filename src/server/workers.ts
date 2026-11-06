import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import {
  computeCisDeduction,
  canTransitionPayment,
  defaultCisBandFor,
  defaultRegimeFor,
  cisRateBandToBp,
  shiftGrossPence,
  type CisRateBand,
  type WorkerPaymentStatus,
  type WorkerRegime,
  type WorkerStatusValue,
} from "@/lib/worker-calc";
import { currentTaxYearAndQuarter } from "@/server/tax-quarters";

// ---------------------------------------------------------------------------
// Workers for Hire — casual labour DAOs (employee ↔ CIS subcontractor).
//
// Money convention: integer pence (BigInt in DB, number in DTOs).
// Tenant convention: every read/write scoped by businessId; cross-tenant
// access 404s (isolation suite). Soft-delete via Worker.deletedAt.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type WorkerRateUnitValue = "HOUR" | "DAY" | "WEEK" | "JOB";

export interface WorkerDto {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  county: string | null;
  postcode: string | null;
  status: WorkerStatusValue;
  utr: string | null;
  nationalInsuranceNumber: string | null;
  verificationReference: string | null;
  verifiedAt: string | null;
  cisRateBand: CisRateBand | null;
  defaultRatePence: number | null;
  defaultRateUnit: WorkerRateUnitValue | null;
  rightToWorkCheckedAt: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkerAssessmentDto {
  id: string;
  workerId: string;
  answersJson: string;
  outcome: WorkerStatusValue;
  disclaimerAcceptedAt: string;
  cestUrl: string | null;
  assessedAt: string;
  assessedById: string | null;
}

export interface WorkerShiftDto {
  id: string;
  workerId: string;
  jobId: string | null;
  date: string;
  hours: number;
  ratePenceAtTime: number;
  /** Rate basis for this shift (HOUR is the default, so rows stay backwards compatible). */
  rateUnit: WorkerRateUnitValue;
  note: string | null;
  paymentId: string | null;
}

export interface WorkerPaymentDto {
  id: string;
  workerId: string;
  jobId: string | null;
  periodStart: string;
  periodEnd: string;
  regime: WorkerRegime;
  grossPence: number;
  cisDisregardsPence: number;
  cisRateBp: number | null;
  cisDeductionPence: number;
  netPence: number;
  status: WorkerPaymentStatus;
  approvedAt: string | null;
  paidAt: string | null;
  method: string | null;
  jobCostEntryId: string | null;
  expenseId: string | null;
  notes: string | null;
  shiftIds: string[];
}

// ---------------------------------------------------------------------------
// Serialization
// ---------------------------------------------------------------------------

type WorkerRow = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  county: string | null;
  postcode: string | null;
  status: WorkerStatusValue;
  utr: string | null;
  nationalInsuranceNumber: string | null;
  verificationReference: string | null;
  verifiedAt: Date | null;
  cisRateBand: CisRateBand | null;
  defaultRatePence: bigint | null;
  defaultRateUnit: WorkerRateUnitValue | null;
  rightToWorkCheckedAt: Date | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
};

function serializeWorker(row: WorkerRow): WorkerDto {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    email: row.email,
    addressLine1: row.addressLine1,
    addressLine2: row.addressLine2,
    city: row.city,
    county: row.county,
    postcode: row.postcode,
    status: row.status,
    utr: row.utr,
    nationalInsuranceNumber: row.nationalInsuranceNumber,
    verificationReference: row.verificationReference,
    verifiedAt: row.verifiedAt?.toISOString() ?? null,
    cisRateBand: row.cisRateBand,
    defaultRatePence: row.defaultRatePence === null ? null : Number(row.defaultRatePence),
    defaultRateUnit: row.defaultRateUnit,
    rightToWorkCheckedAt: row.rightToWorkCheckedAt?.toISOString() ?? null,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeAssessment(row: {
  id: string;
  workerId: string;
  answersJson: string;
  outcome: WorkerStatusValue;
  disclaimerAcceptedAt: Date;
  cestUrl: string | null;
  assessedAt: Date;
  assessedById: string | null;
}): WorkerAssessmentDto {
  return {
    id: row.id,
    workerId: row.workerId,
    answersJson: row.answersJson,
    outcome: row.outcome,
    disclaimerAcceptedAt: row.disclaimerAcceptedAt.toISOString(),
    cestUrl: row.cestUrl,
    assessedAt: row.assessedAt.toISOString(),
    assessedById: row.assessedById,
  };
}

function serializeShift(
  row: {
    id: string;
    workerId: string;
    jobId: string | null;
    date: Date;
    hours: number;
    ratePenceAtTime: bigint;
    rateUnit: WorkerRateUnitValue;
    note: string | null;
    paymentLinks?: { paymentId: string; payment?: { status: WorkerPaymentStatus } }[];
  },
): WorkerShiftDto {
  // A shift counts as paid if linked to any non-cancelled payment.
  const activeLink = row.paymentLinks?.find((l) => l.payment?.status !== "CANCELLED");
  return {
    id: row.id,
    workerId: row.workerId,
    jobId: row.jobId,
    date: row.date.toISOString(),
    hours: row.hours,
    ratePenceAtTime: Number(row.ratePenceAtTime),
    rateUnit: row.rateUnit,
    note: row.note,
    paymentId: activeLink?.paymentId ?? null,
  };
}

function serializePayment(row: {
  id: string;
  workerId: string;
  jobId: string | null;
  periodStart: Date;
  periodEnd: Date;
  regime: WorkerRegime;
  grossPence: bigint;
  cisDisregardsPence: bigint;
  cisRateBp: number | null;
  cisDeductionPence: bigint;
  netPence: bigint;
  status: WorkerPaymentStatus;
  approvedAt: Date | null;
  paidAt: Date | null;
  method: string | null;
  jobCostEntryId: string | null;
  expenseId: string | null;
  notes: string | null;
  shiftLinks?: { shiftId: string }[];
}): WorkerPaymentDto {
  return {
    id: row.id,
    workerId: row.workerId,
    jobId: row.jobId,
    periodStart: row.periodStart.toISOString(),
    periodEnd: row.periodEnd.toISOString(),
    regime: row.regime,
    grossPence: Number(row.grossPence),
    cisDisregardsPence: Number(row.cisDisregardsPence),
    cisRateBp: row.cisRateBp,
    cisDeductionPence: Number(row.cisDeductionPence),
    netPence: Number(row.netPence),
    status: row.status,
    approvedAt: row.approvedAt?.toISOString() ?? null,
    paidAt: row.paidAt?.toISOString() ?? null,
    method: row.method,
    jobCostEntryId: row.jobCostEntryId,
    expenseId: row.expenseId,
    notes: row.notes,
    shiftIds: row.shiftLinks?.map((l) => l.shiftId) ?? [],
  };
}

// ---------------------------------------------------------------------------
// Workers CRUD
// ---------------------------------------------------------------------------

export interface WorkerCreateInput {
  name: string;
  phone?: string | null;
  email?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  county?: string | null;
  postcode?: string | null;
  utr?: string | null;
  nationalInsuranceNumber?: string | null;
  verificationReference?: string | null;
  cisRateBand?: CisRateBand | null;
  defaultRatePence?: number | null;
  defaultRateUnit?: WorkerRateUnitValue | null;
  rightToWorkCheckedAt?: Date | null;
  notes?: string | null;
}

export type WorkerUpdateInput = Partial<WorkerCreateInput> & {
  status?: WorkerStatusValue;
  verifiedAt?: Date | null;
};

export async function listWorkers(businessId: string, opts: { q?: string } = {}): Promise<WorkerDto[]> {
  const rows = await db.worker.findMany({
    where: {
      businessId,
      deletedAt: null,
      ...(opts.q
        ? {
            OR: [
              { name: { contains: opts.q, mode: "insensitive" } },
              { phone: { contains: opts.q, mode: "insensitive" } },
              { email: { contains: opts.q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: { name: "asc" },
  });
  return rows.map(serializeWorker);
}

export async function getWorker(businessId: string, workerId: string): Promise<WorkerDto & { latestAssessment: WorkerAssessmentDto | null }> {
  const row = await db.worker.findFirst({
    where: { id: workerId, businessId, deletedAt: null },
    include: {
      assessments: { orderBy: { assessedAt: "desc" }, take: 1 },
    },
  });
  if (!row) throw new ApiError("Worker not found", 404);
  const { assessments, ...rest } = row;
  return {
    ...serializeWorker(rest),
    latestAssessment: assessments[0] ? serializeAssessment(assessments[0]) : null,
  };
}

export async function createWorker(businessId: string, data: WorkerCreateInput): Promise<WorkerDto> {
  const row = await db.worker.create({
    data: {
      businessId,
      name: data.name.trim(),
      phone: data.phone ?? null,
      email: data.email ?? null,
      addressLine1: data.addressLine1 ?? null,
      addressLine2: data.addressLine2 ?? null,
      city: data.city ?? null,
      county: data.county ?? null,
      postcode: data.postcode ?? null,
      utr: data.utr ?? null,
      nationalInsuranceNumber: data.nationalInsuranceNumber ?? null,
      verificationReference: data.verificationReference ?? null,
      cisRateBand: data.cisRateBand ?? null,
      defaultRatePence: data.defaultRatePence == null ? null : BigInt(Math.round(data.defaultRatePence)),
      defaultRateUnit: data.defaultRateUnit ?? null,
      rightToWorkCheckedAt: data.rightToWorkCheckedAt ?? null,
      notes: data.notes ?? null,
    },
  });
  return serializeWorker(row);
}

export async function updateWorker(businessId: string, workerId: string, data: WorkerUpdateInput): Promise<WorkerDto> {
  const existing = await db.worker.findFirst({ where: { id: workerId, businessId, deletedAt: null } });
  if (!existing) throw new ApiError("Worker not found", 404);

  const row = await db.worker.update({
    where: { id: workerId },
    data: {
      ...(data.name !== undefined ? { name: data.name.trim() } : {}),
      ...(data.phone !== undefined ? { phone: data.phone } : {}),
      ...(data.email !== undefined ? { email: data.email } : {}),
      ...(data.addressLine1 !== undefined ? { addressLine1: data.addressLine1 } : {}),
      ...(data.addressLine2 !== undefined ? { addressLine2: data.addressLine2 } : {}),
      ...(data.city !== undefined ? { city: data.city } : {}),
      ...(data.county !== undefined ? { county: data.county } : {}),
      ...(data.postcode !== undefined ? { postcode: data.postcode } : {}),
      ...(data.utr !== undefined ? { utr: data.utr } : {}),
      ...(data.nationalInsuranceNumber !== undefined ? { nationalInsuranceNumber: data.nationalInsuranceNumber } : {}),
      ...(data.verificationReference !== undefined ? { verificationReference: data.verificationReference } : {}),
      ...(data.verifiedAt !== undefined ? { verifiedAt: data.verifiedAt } : {}),
      ...(data.cisRateBand !== undefined ? { cisRateBand: data.cisRateBand } : {}),
      ...(data.defaultRatePence !== undefined
        ? { defaultRatePence: data.defaultRatePence == null ? null : BigInt(Math.round(data.defaultRatePence)) }
        : {}),
      ...(data.defaultRateUnit !== undefined ? { defaultRateUnit: data.defaultRateUnit } : {}),
      ...(data.rightToWorkCheckedAt !== undefined ? { rightToWorkCheckedAt: data.rightToWorkCheckedAt } : {}),
      ...(data.notes !== undefined ? { notes: data.notes } : {}),
      ...(data.status !== undefined ? { status: data.status } : {}),
    },
  });
  return serializeWorker(row);
}

/** Soft-delete — payments/shifts keep their worker reference for history. */
export async function softDeleteWorker(businessId: string, workerId: string): Promise<void> {
  const existing = await db.worker.findFirst({ where: { id: workerId, businessId, deletedAt: null } });
  if (!existing) throw new ApiError("Worker not found", 404);
  await db.worker.update({ where: { id: workerId }, data: { deletedAt: new Date() } });
}

// ---------------------------------------------------------------------------
// Status assessments
// ---------------------------------------------------------------------------

export interface AssessmentInput {
  answers: Record<string, boolean>;
  outcome: "SELF_EMPLOYED" | "EMPLOYEE";
  cestUrl?: string;
}

export async function recordWorkerAssessment(
  businessId: string,
  workerId: string,
  userId: string,
  input: AssessmentInput,
): Promise<WorkerAssessmentDto> {
  const worker = await db.worker.findFirst({ where: { id: workerId, businessId, deletedAt: null } });
  if (!worker) throw new ApiError("Worker not found", 404);

  const row = await db.workerStatusAssessment.create({
    data: {
      workerId,
      businessId,
      answersJson: JSON.stringify(input.answers),
      outcome: input.outcome,
      disclaimerAcceptedAt: new Date(),
      cestUrl: input.cestUrl ?? null,
      assessedById: userId,
    },
  });
  // Confirmed assessment flips the worker's status — UNDETERMINED never sticks.
  await db.worker.update({ where: { id: workerId }, data: { status: input.outcome } });
  return serializeAssessment(row);
}

export async function listWorkerAssessments(businessId: string, workerId: string): Promise<WorkerAssessmentDto[]> {
  const worker = await db.worker.findFirst({ where: { id: workerId, businessId, deletedAt: null } });
  if (!worker) throw new ApiError("Worker not found", 404);
  const rows = await db.workerStatusAssessment.findMany({
    where: { workerId, businessId },
    orderBy: { assessedAt: "desc" },
  });
  return rows.map(serializeAssessment);
}

// ---------------------------------------------------------------------------
// Shifts
// ---------------------------------------------------------------------------

export interface ShiftCreateInput {
  date: Date;
  hours: number;
  ratePence: number;
  /** Explicitly the worker's default basis when unset. */
  rateUnit?: WorkerRateUnitValue | null;
  jobId?: string | null;
  note?: string | null;
}

async function assertJob(businessId: string, jobId: string | null | undefined): Promise<void> {
  if (!jobId) return;
  const job = await db.jobCosting.findFirst({ where: { id: jobId, businessId }, select: { id: true } });
  if (!job) throw new ApiError("Job not found", 404);
}

export async function createWorkerShift(businessId: string, workerId: string, data: ShiftCreateInput): Promise<WorkerShiftDto> {
  const worker = await db.worker.findFirst({ where: { id: workerId, businessId, deletedAt: null } });
  if (!worker) throw new ApiError("Worker not found", 404);
  await assertJob(businessId, data.jobId);

  const row = await db.workerShift.create({
    data: {
      workerId,
      businessId,
      jobId: data.jobId ?? null,
      date: data.date,
      hours: data.hours,
      ratePenceAtTime: BigInt(Math.round(data.ratePence)),
      ...(data.rateUnit !== undefined ? { rateUnit: data.rateUnit ?? "HOUR" } : {}),
      note: data.note ?? null,
    },
    include: { paymentLinks: { include: { payment: { select: { status: true } } } } },
  });
  return serializeShift(row);
}

export async function listWorkerShifts(
  businessId: string,
  opts: { workerId?: string; from?: Date; to?: Date; unpaidOnly?: boolean } = {},
): Promise<WorkerShiftDto[]> {
  const rows = await db.workerShift.findMany({
    where: {
      businessId,
      ...(opts.workerId ? { workerId: opts.workerId } : {}),
      ...(opts.from || opts.to
        ? {
            date: {
              ...(opts.from ? { gte: opts.from } : {}),
              ...(opts.to ? { lte: opts.to } : {}),
            },
          }
        : {}),
    },
    include: { paymentLinks: { include: { payment: { select: { status: true } } } } },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
  });
  const dtos = rows.map(serializeShift);
  return opts.unpaidOnly ? dtos.filter((s) => s.paymentId === null) : dtos;
}

export async function updateWorkerShift(
  businessId: string,
  shiftId: string,
  data: Partial<ShiftCreateInput>,
): Promise<WorkerShiftDto> {
  const existing = await db.workerShift.findFirst({
    where: { id: shiftId, businessId },
    include: { paymentLinks: { include: { payment: { select: { status: true } } } } },
  });
  // If the stored basis is unset, an omitted rateUnit means "leave it alone".
  // null explicitly resets to the HOUR default (see update below).
  if (data.rateUnit !== undefined && data.rateUnit !== null) {
    const allowed = ["HOUR", "DAY", "WEEK", "JOB"];
    if (!allowed.includes(data.rateUnit)) throw new ApiError("Unknown rate unit", 400);
  }
  if (!existing) throw new ApiError("Shift not found", 404);
  const paid = existing.paymentLinks.some((l) => l.payment?.status === "PAID" || l.payment?.status === "APPROVED");
  if (paid) throw new ApiError("This shift is on an approved or paid run — it can no longer be edited", 409);
  if (data.jobId !== undefined) await assertJob(businessId, data.jobId);

  const row = await db.workerShift.update({
    where: { id: shiftId },
    data: {
      ...(data.date !== undefined ? { date: data.date } : {}),
      ...(data.hours !== undefined ? { hours: data.hours } : {}),
      ...(data.rateUnit !== undefined ? { rateUnit: data.rateUnit ?? "HOUR" } : {}),
      ...(data.ratePence !== undefined ? { ratePenceAtTime: BigInt(Math.round(data.ratePence)) } : {}),
      ...(data.jobId !== undefined ? { jobId: data.jobId } : {}),
      ...(data.note !== undefined ? { note: data.note } : {}),
    },
    include: { paymentLinks: { include: { payment: { select: { status: true } } } } },
  });
  return serializeShift(row);
}

export async function deleteWorkerShift(businessId: string, shiftId: string): Promise<void> {
  const existing = await db.workerShift.findFirst({
    where: { id: shiftId, businessId },
    include: { paymentLinks: { include: { payment: { select: { status: true } } } } },
  });
  if (!existing) throw new ApiError("Shift not found", 404);
  const paid = existing.paymentLinks.some((l) => l.payment?.status === "PAID" || l.payment?.status === "APPROVED");
  if (paid) throw new ApiError("This shift is on an approved or paid run — it can no longer be deleted", 409);
  // Restrict would block; drop draft links first.
  await db.workerPaymentShift.deleteMany({ where: { shiftId } });
  await db.workerShift.delete({ where: { id: shiftId } });
}

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------

export interface PaymentLineInput {
  workerId: string;
  hours?: number;
  ratePence?: number;
  grossPence?: number;
  cisDisregardsPence?: number;
  shiftIds?: string[];
}

export interface PaymentRunInput {
  periodStart: Date;
  periodEnd: Date;
  jobId?: string | null;
  method?: string | null;
  notes?: string | null;
  lines: PaymentLineInput[];
}

async function loadWorkerForBusiness(businessId: string, workerId: string) {
  const worker = await db.worker.findFirst({ where: { id: workerId, businessId, deletedAt: null } });
  if (!worker) throw new ApiError("Worker not found", 404);
  return worker;
}

function computeLineGross(line: PaymentLineInput, defaultRatePence: bigint | null): number {
  if (line.grossPence != null) return Math.round(line.grossPence);
  if (line.shiftIds && line.shiftIds.length > 0) return 0; // filled by caller from shift rows
  if (line.hours != null) {
    const rate = line.ratePence != null ? line.ratePence : defaultRatePence != null ? Number(defaultRatePence) : null;
    if (rate == null) throw new ApiError("A rate is required to pay by hours", 400);
    return Math.round(line.hours * rate);
  }
  throw new ApiError("Each payment line needs a gross amount or hours", 400);
}

export async function createWorkerPaymentRun(businessId: string, input: PaymentRunInput): Promise<WorkerPaymentDto[]> {
  await assertJob(businessId, input.jobId);

  const payments: WorkerPaymentDto[] = [];

  await db.$transaction(async (tx) => {
    for (const line of input.lines) {
      const worker = await loadWorkerForBusiness(businessId, line.workerId);

      // Validate + total shift gross.
      let shiftGross = 0;
      const shiftIds = line.shiftIds ?? [];
      if (shiftIds.length > 0) {
        const shifts = await tx.workerShift.findMany({
          where: { id: { in: shiftIds }, businessId, workerId: line.workerId },
          include: { paymentLinks: { include: { payment: { select: { status: true } } } } },
        });
        if (shifts.length !== shiftIds.length) throw new ApiError("One or more shifts not found for this worker", 400);
        for (const s of shifts) {
          const locked = s.paymentLinks.some((l) => l.payment?.status === "APPROVED" || l.payment?.status === "PAID");
          if (locked) throw new ApiError(`Shift ${s.id} is already on an approved or paid run`, 409);
          // `hours` holds the quantity in the shift's rate unit (days for DAY,
          // hours for HOUR), so qty × rate is unit-agnostic.
          shiftGross += shiftGrossPence(s.hours, Number(s.ratePenceAtTime));
        }
      }

      const gross = shiftIds.length > 0 ? (line.grossPence != null ? Math.round(line.grossPence) : shiftGross) : computeLineGross(line, worker.defaultRatePence);
      if (gross <= 0) throw new ApiError(`No payable amount for ${worker.name}`, 400);

      const regime = defaultRegimeFor(worker.status, { utr: worker.utr });
      const disregards = Math.max(0, Math.round(line.cisDisregardsPence ?? 0));

      let cisRateBp: number | null = null;
      let cisDeduction = 0;
      let net = gross;
      if (regime === "CIS_SUBCONTRACTOR") {
        const band = defaultCisBandFor({ cisRateBand: worker.cisRateBand, utr: worker.utr });
        cisRateBp = cisRateBandToBp(band);
        const result = computeCisDeduction({ grossPence: gross, disregardsPence: disregards, rateBp: cisRateBp });
        cisDeduction = result.deductionPence;
        net = result.netPence;
      }

      const payment = await tx.workerPayment.create({
        data: {
          workerId: line.workerId,
          businessId,
          jobId: input.jobId ?? null,
          periodStart: input.periodStart,
          periodEnd: input.periodEnd,
          regime,
          grossPence: BigInt(gross),
          cisDisregardsPence: BigInt(regime === "CIS_SUBCONTRACTOR" ? disregards : 0),
          cisRateBp,
          cisDeductionPence: BigInt(cisDeduction),
          netPence: BigInt(net),
          status: "DRAFT",
          method: input.method ?? null,
          notes: input.notes ?? null,
        },
        include: { shiftLinks: true },
      });

      if (shiftIds.length > 0) {
        await tx.workerPaymentShift.createMany({
          data: shiftIds.map((shiftId) => ({ paymentId: payment.id, shiftId })),
        });
      }

      payments.push(serializePayment(payment));
    }
  });

  return payments;
}

export async function listWorkerPayments(
  businessId: string,
  opts: { workerId?: string; status?: WorkerPaymentStatus; from?: Date; to?: Date } = {},
): Promise<WorkerPaymentDto[]> {
  const rows = await db.workerPayment.findMany({
    where: {
      businessId,
      ...(opts.workerId ? { workerId: opts.workerId } : {}),
      ...(opts.status ? { status: opts.status } : {}),
      ...(opts.from || opts.to
        ? {
            periodEnd: {
              ...(opts.from ? { gte: opts.from } : {}),
              ...(opts.to ? { lte: opts.to } : {}),
            },
          }
        : {}),
    },
    include: { shiftLinks: true },
    orderBy: [{ periodEnd: "desc" }, { createdAt: "desc" }],
  });
  return rows.map(serializePayment);
}

export async function getWorkerPayment(businessId: string, paymentId: string): Promise<WorkerPaymentDto> {
  const row = await db.workerPayment.findFirst({
    where: { id: paymentId, businessId },
    include: { shiftLinks: true },
  });
  if (!row) throw new ApiError("Payment not found", 404);
  return serializePayment(row);
}

/**
 * Transition a payment through the state machine. PAID additionally mirrors
 * the payment into JobCostEntry (job profitability) and BusinessExpense
 * (MTD tax-quarter ledger) — gross basis, in the paidAt tax quarter.
 */
export async function setWorkerPaymentStatus(
  businessId: string,
  paymentId: string,
  next: WorkerPaymentStatus,
  opts: { method?: string | null } = {},
): Promise<WorkerPaymentDto> {
  const payment = await db.workerPayment.findFirst({
    where: { id: paymentId, businessId },
    include: { shiftLinks: true, worker: { select: { name: true, status: true } } },
  });
  if (!payment) throw new ApiError("Payment not found", 404);
  if (!canTransitionPayment(payment.status, next)) {
    throw new ApiError(`Cannot move a ${payment.status} payment to ${next}`, 409);
  }

  const now = new Date();

  const updated = await db.$transaction(async (tx) => {
    const data: Record<string, unknown> = { status: next };
    if (next === "APPROVED") data.approvedAt = now;
    if (next === "PAID") {
      if (opts.method !== undefined) data.method = opts.method;
      data.paidAt = now;
    }
    if (next === "CANCELLED" && payment.status === "APPROVED") {
      // keep approvedAt for audit; status alone gates further transitions
    }

    const row = await tx.workerPayment.update({
      where: { id: paymentId },
      data,
      include: { shiftLinks: true },
    });

    if (next === "PAID") {
      // 1. Job cost mirror — full gross cost to the business (CIS deduction
      //    is a liability to HMRC, not a cost reduction).
      if (payment.jobId && !payment.jobCostEntryId) {
        const costType = payment.regime === "CIS_SUBCONTRACTOR" ? "SUBCONTRACTOR" : "LABOUR";
        const costEntry = await tx.jobCostEntry.create({
          data: {
            jobId: payment.jobId,
            type: costType,
            description: `Worker payment — ${payment.worker.name}`,
            amountPence: payment.grossPence,
            date: now,
            workerId: payment.workerId,
            notes: `worker-payment:${paymentId}`,
          },
        });
        await tx.workerPayment.update({ where: { id: paymentId }, data: { jobCostEntryId: costEntry.id } });
        row.jobCostEntryId = costEntry.id;
      }

      // 2. MTD expense mirror — gross to the right HMRC category in the
      //    tax quarter containing paidAt.
      if (!payment.expenseId) {
        const { taxYear, quarter } = currentTaxYearAndQuarter(now);
        let taxQuarter = await tx.taxQuarter.findUnique({
          where: { businessId_taxYear_quarter: { businessId, taxYear, quarter } },
        });
        if (!taxQuarter) {
          taxQuarter = await tx.taxQuarter.create({
            data: {
              businessId,
              taxYear,
              quarter,
              startDate: new Date(Date.UTC(taxYear - 1, 3, 6)),
              endDate: new Date(Date.UTC(taxYear, 3, 5)),
              deadline: new Date(Date.UTC(taxYear, 6, 31)),
              status: "CURRENT",
            },
          });
        }
        if (taxQuarter.status !== "CLOSED" && taxQuarter.status !== "SUBMITTED") {
          const categoryCode = payment.regime === "CIS_SUBCONTRACTOR" ? "cis" : "staff";
          const category = await tx.hmrcExpenseCategory.findUnique({ where: { code: categoryCode } });
          if (category) {
            const expense = await tx.businessExpense.create({
              data: {
                businessId,
                taxQuarterId: taxQuarter.id,
                hmrcCategoryId: category.id,
                date: now,
                description: `Worker payment — ${payment.worker.name}`,
                amountPence: payment.grossPence,
                isVatReclaimable: false,
              },
            });
            await tx.workerPayment.update({ where: { id: paymentId }, data: { expenseId: expense.id } });
            row.expenseId = expense.id;
          }
        }
      }
    }

    return row;
  });

  return serializePayment(updated);
}

/** Delete a DRAFT payment (and its shift links). Approved/paid rows are immutable. */
export async function deleteWorkerPayment(businessId: string, paymentId: string): Promise<void> {
  const payment = await db.workerPayment.findFirst({ where: { id: paymentId, businessId } });
  if (!payment) throw new ApiError("Payment not found", 404);
  if (payment.status !== "DRAFT") throw new ApiError("Only draft payments can be deleted", 409);
  await db.workerPayment.delete({ where: { id: paymentId } });
}

// ---------------------------------------------------------------------------
// Payroll CSV export (PAYE-casual — "run payroll elsewhere")
// ---------------------------------------------------------------------------

export interface PayrollExportRow {
  workerName: string;
  periodStart: string;
  periodEnd: string;
  grossPence: number;
  paymentId: string;
  method: string | null;
}

export async function listPayrollExportRows(businessId: string, from: Date, to: Date): Promise<PayrollExportRow[]> {
  const rows = await db.workerPayment.findMany({
    where: {
      businessId,
      status: "PAID",
      regime: "PAYE_CASUAL",
      paidAt: { gte: from, lte: to },
    },
    include: { worker: { select: { name: true } } },
    orderBy: { paidAt: "asc" },
  });
  return rows.map((r) => ({
    workerName: r.worker.name,
    periodStart: r.periodStart.toISOString().slice(0, 10),
    periodEnd: r.periodEnd.toISOString().slice(0, 10),
    grossPence: Number(r.grossPence),
    paymentId: r.id,
    method: r.method,
  }));
}
