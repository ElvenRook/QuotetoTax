import { computeBreakdown } from "@/lib/calc/quote";
import type { CalcConfig, CalcLineItemInput } from "@/lib/calc/types";

// ---------------------------------------------------------------------------
// Job variations (change orders) — PM-3 domain rules.
// Pure, dependency-free: status machine, labels and the projection helper that
// answers "what does approving this variation do to the contract total?"
// (the exact figure shown to the customer on the approval screen, computed by
// the same integer engine that writes the real totals — never re-derived).
// ---------------------------------------------------------------------------

export const VARIATION_STATUSES = ["DRAFT", "SENT", "APPROVED", "DECLINED"] as const;
export type VariationStatus = (typeof VARIATION_STATUSES)[number];

/** Allowed status transitions. SENT → DRAFT is "revoke the share link".
 *  APPROVED/DECLINED are terminal — money has (or has deliberately not)
 *  landed on the quotation. */
export const VARIATION_TRANSITIONS: Record<VariationStatus, readonly VariationStatus[]> = {
  DRAFT: ["SENT"],
  SENT: ["APPROVED", "DECLINED", "DRAFT"],
  APPROVED: [],
  DECLINED: [],
};

export function canTransitionVariation(from: VariationStatus, to: VariationStatus): boolean {
  return VARIATION_TRANSITIONS[from].includes(to);
}

/** Terminal states — no further action is possible. */
export function isVariationTerminal(status: VariationStatus): boolean {
  return status === "APPROVED" || status === "DECLINED";
}

/** Only DRAFT variations may be edited or deleted. */
export function canEditVariation(status: VariationStatus): boolean {
  return status === "DRAFT";
}

export const VARIATION_STATUS_LABELS: Record<VariationStatus, string> = {
  DRAFT: "Draft",
  SENT: "Awaiting approval",
  APPROVED: "Approved",
  DECLINED: "Declined",
};

export function variationStatusChipClasses(status: VariationStatus): string {
  switch (status) {
    case "APPROVED":
      return "bg-green-50 text-green-700";
    case "SENT":
      return "bg-amber-50 text-amber-700";
    case "DECLINED":
      return "bg-red-50 text-red-700";
    case "DRAFT":
    default:
      return "bg-slate-100 text-slate-700";
  }
}

/** Description written to the accepted quotation's line item on approval —
 *  the "Variation:" prefix keeps provenance visible in the quote editor and
 *  on any invoice rendered from these lines. */
export function variationLineDescription(title: string): string {
  const desc = title.trim();
  if (!desc) return "Variation";
  return /^variation:/i.test(desc) ? desc : `Variation: ${desc}`;
}

// ---------------------------------------------------------------------------
// Projection — before/after contract totals with the variation applied.
// ---------------------------------------------------------------------------

export interface VariationProjection {
  /** Contract total (grand, incl. VAT) without the variation. */
  beforeGrandTotalPence: number;
  /** Contract total (grand, incl. VAT) with the variation applied. */
  afterGrandTotalPence: number;
  /** Change to the ex-VAT (price excl. VAT) figure. */
  netDeltaPence: number;
  /** Change to the VAT figure. */
  vatDeltaPence: number;
  /** Change to the grand total (what the customer actually pays extra). */
  grandDeltaPence: number;
}

/** Run the deterministic calc engine over the quote's line items twice —
 *  without and with the variation line — and report the delta. The customer
 *  approves exactly this figure; approveVariation appends the same line and
 *  applyTotals recomputes it, so the preview can never drift from reality.
 *
 *  Callers pass both arrays so the function stays pure:
 *   • pending variation — before = current lines, after = current + candidate
 *   • approved variation — before = current lines minus the linked line item,
 *     after = current lines (the line is already in the quote). */
export function projectVariationImpact(
  config: CalcConfig,
  itemsBefore: CalcLineItemInput[],
  itemsAfter: CalcLineItemInput[],
): VariationProjection {
  const before = computeBreakdown(itemsBefore, config);
  const after = computeBreakdown(itemsAfter, config);
  return {
    beforeGrandTotalPence: before.grandTotalPence,
    afterGrandTotalPence: after.grandTotalPence,
    netDeltaPence: after.priceExclVatPence - before.priceExclVatPence,
    vatDeltaPence: after.vatAmountPence - before.vatAmountPence,
    grandDeltaPence: after.grandTotalPence - before.grandTotalPence,
  };
}
