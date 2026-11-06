"use client";

import { cn } from "@/lib/cn";

// Client-side DTO mirrors (import type only — no runtime server imports).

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
  status: "UNDETERMINED" | "SELF_EMPLOYED" | "EMPLOYEE";
  utr: string | null;
  nationalInsuranceNumber: string | null;
  verificationReference: string | null;
  verifiedAt: string | null;
  cisRateBand: "STANDARD" | "HIGHER" | "GROSS" | null;
  defaultRatePence: number | null;
  defaultRateUnit: string | null;
  rightToWorkCheckedAt: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  latestAssessment?: {
    id: string;
    outcome: string;
    assessedAt: string;
    answersJson: string;
  } | null;
}

export interface WorkerShiftDto {
  id: string;
  workerId: string;
  jobId: string | null;
  date: string;
  hours: number;
  ratePenceAtTime: number;
  /** Unit the rate applies to — `hours` holds the quantity in this unit (e.g. days for DAY). */
  rateUnit: WorkerRateUnitValue;
  note: string | null;
  paymentId: string | null;
}

/** Mirrors the Prisma `WorkerRateUnit` enum. */
export type WorkerRateUnitValue = "HOUR" | "DAY" | "WEEK" | "JOB";

/** Short suffix for rate displays, e.g. `£150.00/day`. */
export function rateUnitSuffix(unit: string | null | undefined): "hr" | "day" | "week" | "job" {
  switch (unit) {
    case "DAY":
      return "day";
    case "WEEK":
      return "week";
    case "JOB":
      return "job";
    default:
      return "hr";
  }
}

/** Quantity noun for a rate unit, e.g. "Days" (the shift form's field label). */
export function rateQuantityLabel(unit: string | null | undefined): string {
  switch (unit) {
    case "DAY":
      return "Days";
    case "WEEK":
      return "Weeks";
    case "JOB":
      return "Jobs";
    default:
      return "Hours";
  }
}

/** Short quantity abbreviation for shift rows, e.g. `2d`, `7.5h`. */
export function rateQuantityAbbr(unit: string | null | undefined): "h" | "d" | "w" | "job" {
  switch (unit) {
    case "DAY":
      return "d";
    case "WEEK":
      return "w";
    case "JOB":
      return "job";
    default:
      return "h";
  }
}

export interface WorkerPaymentDto {
  id: string;
  workerId: string;
  jobId: string | null;
  periodStart: string;
  periodEnd: string;
  regime: "CIS_SUBCONTRACTOR" | "PAYE_CASUAL";
  grossPence: number;
  cisDisregardsPence: number;
  cisRateBp: number | null;
  cisDeductionPence: number;
  netPence: number;
  status: "DRAFT" | "APPROVED" | "PAID" | "CANCELLED";
  approvedAt: string | null;
  paidAt: string | null;
  method: string | null;
  jobCostEntryId: string | null;
  expenseId: string | null;
  notes: string | null;
  shiftIds: string[];
}

export const STATUS_LABELS: Record<WorkerDto["status"], string> = {
  UNDETERMINED: "Not assessed",
  SELF_EMPLOYED: "Self-employed",
  EMPLOYEE: "Employee",
};

export const CIS_BAND_LABELS: Record<string, string> = {
  STANDARD: "CIS 20%",
  HIGHER: "CIS 30%",
  GROSS: "CIS gross (0%)",
};

export const PAYMENT_STATUS_LABELS: Record<WorkerPaymentDto["status"], string> = {
  DRAFT: "Draft",
  APPROVED: "Approved",
  PAID: "Paid",
  CANCELLED: "Cancelled",
};

export function WorkerStatusChip({ status }: { status: WorkerDto["status"] }) {
  const styles: Record<WorkerDto["status"], string> = {
    UNDETERMINED:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300",
    SELF_EMPLOYED:
      "border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-300",
    EMPLOYEE:
      "border-purple-200 bg-purple-50 text-purple-800 dark:border-purple-800 dark:bg-purple-950 dark:text-purple-300",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
        styles[status],
      )}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}

export function PaymentStatusChip({ status }: { status: WorkerPaymentDto["status"] }) {
  const styles: Record<WorkerPaymentDto["status"], string> = {
    DRAFT: "border-slate-200 bg-slate-100 text-slate-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
    APPROVED:
      "border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-300",
    PAID: "border-green-200 bg-green-50 text-green-800 dark:border-green-800 dark:bg-green-950 dark:text-green-300",
    CANCELLED:
      "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
        styles[status],
      )}
    >
      {PAYMENT_STATUS_LABELS[status]}
    </span>
  );
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function fmtPeriod(startIso: string, endIso: string): string {
  return `${fmtDate(startIso)} – ${fmtDate(endIso)}`;
}
