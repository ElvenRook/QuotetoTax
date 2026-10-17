/**
 * Workers for Hire — pure domain maths (no server-only imports).
 *
 * Integer pence in, integer pence out. CIS tax months run 6th→5th
 * (month 1 = 6 Apr – 5 May). Deductions are floored to the penny
 * (never over-deduct — HMRC rounds the CIS liability down).
 */

import type { Money, BasisPoints } from "@/lib/money";

// ---------------------------------------------------------------------------
// CIS rate bands
// ---------------------------------------------------------------------------

export const CIS_RATE_BAND_BP: Record<"STANDARD" | "HIGHER" | "GROSS", BasisPoints> = {
  STANDARD: 2000,
  HIGHER: 3000,
  GROSS: 0,
};

export type CisRateBand = keyof typeof CIS_RATE_BAND_BP;

export function cisRateBandToBp(band: CisRateBand): BasisPoints {
  return CIS_RATE_BAND_BP[band];
}

// ---------------------------------------------------------------------------
// CIS tax months (6th → 5th)
// ---------------------------------------------------------------------------

export interface CisTaxMonth {
  /** HMRC tax year labelled by its ending calendar year (6 Apr 2025 → 5 Apr 2026 = 2026). */
  taxYear: number;
  /** 1 = 6 Apr–5 May … 12 = 6 Mar–5 Apr. */
  month: number;
}

/**
 * CIS tax month containing `date`.
 * Mirrors the taxYear convention of currentTaxYearAndQuarter in
 * src/server/tax-quarters.ts (on/after 6 April → calendarYear + 1).
 */
export function cisTaxMonth(date: Date): CisTaxMonth {
  const y = date.getFullYear();
  const m = date.getMonth(); // 0-indexed
  const onOrAfter6 = date.getDate() >= 6;

  // April: 1–5 belongs to month 12 of the tax year that just started
  // ("ending" year y — 6 Mar–5 Apr of year y-1→y is month 12 of taxYear y).
  if (m === 3 && !onOrAfter6) return { taxYear: y, month: 12 };
  // 6 Apr – 5 Jan boundaries start a new tax year at 6 April.
  // Day < 6 falls in the *previous* month's span (e.g. 5 May is still
  // month 1, which runs 6 Apr – 5 May).
  if (m >= 3) return { taxYear: y + 1, month: onOrAfter6 ? m - 2 : m - 3 };
  // Jan–Mar: month 10 (6 Jan–5 Feb) onwards; day < 6 stays in the previous month.
  return { taxYear: y, month: m + 9 + (onOrAfter6 ? 1 : 0) };
}

/** Human label for a CIS tax month, e.g. "Month 1 (Apr 2025)". */
export function cisMonthLabel(taxYear: number, month: number): string {
  const names = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];
  const name = names[month - 1] ?? "?";
  // Months 1–9 fall in taxYear-1; 10–12 fall in taxYear.
  const year = month <= 9 ? taxYear - 1 : taxYear;
  return `Month ${month} (${name} ${year})`;
}

// ---------------------------------------------------------------------------
// CIS deduction maths
// ---------------------------------------------------------------------------

export interface CisDeductionInput {
  grossPence: Money;
  /** Materials/consumables/fuel/plant-hire paid by the subcontractor — not CIS-liable. */
  disregardsPence: Money;
  rateBp: BasisPoints;
}

export interface CisDeductionResult {
  /** Gross − disregards, floored at 0 — the CIS-liable amount. */
  liablePence: Money;
  /** liable × rate, floored to the penny. */
  deductionPence: Money;
  /** gross − deduction — cash actually paid to the worker. */
  netPence: Money;
}

/**
 * Compute the CIS deduction for one payment. Deduction is floored
 * (never over-deducts); net = gross − deduction (disregards reduce the
 * CIS base only — the worker still receives them in cash).
 */
export function computeCisDeduction(input: CisDeductionInput): CisDeductionResult {
  const gross = Math.max(0, Math.round(input.grossPence));
  const disregards = Math.max(0, Math.round(input.disregardsPence));
  const rateBp = Math.min(10_000, Math.max(0, Math.round(input.rateBp)));
  const liable = Math.max(0, gross - disregards);
  const deduction = Math.floor((liable * rateBp) / 10_000);
  return {
    liablePence: liable,
    deductionPence: deduction,
    netPence: gross - deduction,
  };
}

// ---------------------------------------------------------------------------
// Payment state machine
// ---------------------------------------------------------------------------

export type WorkerPaymentStatus = "DRAFT" | "APPROVED" | "PAID" | "CANCELLED";

const VALID_TRANSITIONS: Record<WorkerPaymentStatus, WorkerPaymentStatus[]> = {
  DRAFT: ["APPROVED", "CANCELLED"],
  APPROVED: ["PAID", "CANCELLED"],
  PAID: [],
  CANCELLED: [],
};

export function canTransitionPayment(from: WorkerPaymentStatus, to: WorkerPaymentStatus): boolean {
  return VALID_TRANSITIONS[from]?.includes(to) ?? false;
}

// ---------------------------------------------------------------------------
// Regime defaults & wizard suggestion
// ---------------------------------------------------------------------------

export type WorkerStatusValue = "UNDETERMINED" | "SELF_EMPLOYED" | "EMPLOYEE";
export type WorkerRegime = "CIS_SUBCONTRACTOR" | "PAYE_CASUAL";

/** Default payment regime for a worker, given their confirmed status + CIS details. */
export function defaultRegimeFor(
  status: WorkerStatusValue,
  opts: { utr?: string | null; cisRateBand?: CisRateBand | null } = {},
): WorkerRegime {
  if (status === "EMPLOYEE") return "PAYE_CASUAL";
  if (status === "SELF_EMPLOYED") return "CIS_SUBCONTRACTOR";
  // UNDETERMINED: UTR on file leans CIS; otherwise casual PAYE record.
  return opts.utr ? "CIS_SUBCONTRACTOR" : "PAYE_CASUAL";
}

/** CIS rate band for a worker payment: honour explicit band, else UTR → STANDARD, none → GROSS. */
export function defaultCisBandFor(opts: {
  cisRateBand?: CisRateBand | null;
  utr?: string | null;
}): CisRateBand {
  if (opts.cisRateBand) return opts.cisRateBand;
  return opts.utr ? "STANDARD" : "GROSS";
}

/**
 * Employment-status checklist answers. Each boolean question: true = the
 * self-employed-indicating answer where noted. Outcome suggestion is a
 * weighted nudge only — the user always confirms the final status.
 */
export interface StatusAnswers {
  /** Worker decides how the job is done (not directed task-by-task). Self-employed indicator. */
  control: boolean;
  /** Could send a substitute if unavailable. Self-employed indicator. */
  substitution: boolean;
  /** Owns their own basic tools (hand tools). Self-employed indicator. */
  ownTools: boolean;
  /** Hirer supplies major plant/machinery (scafflorer, digger, etc.). Employee indicator. */
  hirerPlant: boolean;
  /** Bears own financial risk (fix-price quote, own insurance). Self-employed indicator. */
  financialRisk: boolean;
  /** Paid by results/task rather than time worked. Self-employed indicator. */
  paymentByResults: boolean;
  /** Regularly works for you as part of normal business integration. Employee indicator. */
  integrated: boolean;
}

const WEIGHTS: Record<keyof StatusAnswers, number> = {
  control: 2,
  substitution: 2,
  ownTools: 1,
  hirerPlant: 2,
  financialRisk: 2,
  paymentByResults: 1,
  integrated: 2,
};

/** Positive score = leans self-employed; negative = leans employee; 0 = undecidable. */
export function suggestStatus(answers: StatusAnswers): "SELF_EMPLOYED" | "EMPLOYEE" | "UNDETERMINED" {
  let score = 0;
  if (answers.control) score += WEIGHTS.control;
  if (answers.substitution) score += WEIGHTS.substitution;
  if (answers.ownTools) score += WEIGHTS.ownTools;
  if (answers.financialRisk) score += WEIGHTS.financialRisk;
  if (answers.paymentByResults) score += WEIGHTS.paymentByResults;
  if (answers.hirerPlant) score -= WEIGHTS.hirerPlant;
  if (answers.integrated) score -= WEIGHTS.integrated;
  if (score > 0) return "SELF_EMPLOYED";
  if (score < 0) return "EMPLOYEE";
  return "UNDETERMINED";
}

/** Official HMRC CEST tool — the wizard links here; we never declare status for the user. */
export const CEST_URL = "https://www.gov.uk/check-employment-status-for-tax";

// ---------------------------------------------------------------------------
// Shift → gross helpers
// ---------------------------------------------------------------------------

/** Gross pence for a shift: hours × rate, rounded half-up to whole pence. */
export function shiftGrossPence(hours: number, ratePence: Money): Money {
  const h = Number.isFinite(hours) && hours > 0 ? hours : 0;
  const r = Math.max(0, Math.round(ratePence));
  return Math.round(h * r);
}
