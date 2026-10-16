/**
 * VAT treatment rules for Self Assessment and quarterly aggregation.
 *
 * Implements the HMRC position for VAT-registered businesses (SA103F/S
 * notes, 2025/26 — the rules apply unchanged to 2026/27):
 *
 *   - Traditional (accruals) accounting: income and deductions EXCLUDE VAT,
 *     unless the VAT is not recoverable.
 *   - Cash basis (default since 2024/25): income and expenses INCLUDE VAT;
 *     the net VAT paid to HMRC is then deducted as an "other business
 *     expense" (SA103F box 30), and a net repayment is added as other
 *     business income (box 16).
 *
 * Unregistered businesses never carry input/output VAT in our data, so
 * every rule below collapses to the historical behaviour for them (gross
 * == net, reclaimable VAT == 0).
 *
 * All functions are pure integer-pence maths — no floats, no DB.
 */

export interface TurnoverRow {
  grandTotalPence: number | bigint | null | undefined;
  vatAmountPence: number | bigint | null | undefined;
}

export interface ExpenseVatRow {
  amountPence: number | bigint;
  vatAmountPence?: number | bigint | null;
  isVatReclaimable?: boolean | null;
}

function toN(n: number | bigint | null | undefined): number {
  return n === null || n === undefined ? 0 : Number(n);
}

/**
 * Turnover contribution of one invoice or credit note for the given basis.
 * Cash books contain the VAT, so cash basis counts the gross total;
 * accruals excludes recoverable VAT.
 */
export function turnoverAmountPence(row: TurnoverRow, accountingMethod: string): number {
  const gross = toN(row.grandTotalPence);
  if (accountingMethod === "cash") return gross;
  return gross - toN(row.vatAmountPence);
}

/** Reclaimable input VAT recorded against an expense (0 when not reclaimable). */
export function reclaimableExpenseVatPence(row: ExpenseVatRow): number {
  return row.isVatReclaimable ? toN(row.vatAmountPence) : 0;
}

/**
 * Deductible amount of one expense for the given basis.
 * Cash: the full cash out (gross). Accruals: net of recoverable VAT
 * ("unless VAT is not recoverable" — irrecoverable VAT stays deductible).
 */
export function expenseDeductiblePence(row: ExpenseVatRow, accountingMethod: string): number {
  const gross = toN(row.amountPence);
  if (accountingMethod === "cash") return gross;
  return gross - reclaimableExpenseVatPence(row);
}

/**
 * Derive the VAT component of a GROSS amount at a rate in basis points.
 * e.g. £120 gross at 2000bp → net £100, VAT £20.
 * Integer maths: vat = gross − round(gross × 10000 / (10000 + bp)).
 */
export function vatComponentOfGrossPence(amountPenceGross: number, vatRateBp: number): number {
  const gross = Math.abs(Math.round(amountPenceGross));
  if (!Number.isFinite(vatRateBp) || vatRateBp <= 0 || gross === 0) return 0;
  const net = Math.round((gross * 10_000) / (10_000 + vatRateBp));
  return gross - net;
}

/**
 * Net VAT position for a period.
 * Positive = owed to HMRC; negative = repayable by HMRC.
 */
export function netVatPositionPence(outputVatPence: number, inputVatPence: number): number {
  return Math.round(outputVatPence) - Math.round(inputVatPence);
}

export interface VatAdjustment {
  /** expense = deduct (net VAT paid → box 30); income = add (repayment → box 16). */
  kind: "expense" | "income" | null;
  /** Signed net VAT position (positive = paid, negative = repayment). */
  amountPence: number;
  /** Amount to add to total allowable expenses. */
  expensePence: number;
  /** Amount to add to other business income. */
  incomePence: number;
}

/** Classify a net VAT position into the SA box-30 / other-income treatment. */
export function vatAdjustmentFor(netVatPence: number): VatAdjustment {
  if (netVatPence > 0) {
    return { kind: "expense", amountPence: netVatPence, expensePence: netVatPence, incomePence: 0 };
  }
  if (netVatPence < 0) {
    return { kind: "income", amountPence: netVatPence, expensePence: 0, incomePence: -netVatPence };
  }
  return { kind: null, amountPence: 0, expensePence: 0, incomePence: 0 };
}

const STANDARD_VAT_RATES_BP = [500, 2000];

/**
 * Snap a derived rate to a standard UK VAT rate (5% or 20%) within 1
 * percentage point, else null. 0% is handled by the caller (a zero
 * extraction means "no VAT found", not "0% rate").
 */
export function snapVatRateBp(rateBp: number): number | null {
  if (!Number.isFinite(rateBp) || rateBp <= 0) return null;
  for (const r of STANDARD_VAT_RATES_BP) {
    if (Math.abs(rateBp - r) <= 100) return r;
  }
  return null;
}

/**
 * Derive an expense's VAT fields from a gross total and its VAT amount
 * (receipt OCR / import). Returns null when the figures don't describe a
 * standard-rate VAT transaction.
 */
export function deriveExpenseVat(
  totalPence: number,
  vatPence: number,
): { vatRateBp: number; vatAmountPence: number } | null {
  if (!Number.isFinite(totalPence) || !Number.isFinite(vatPence)) return null;
  const gross = Math.abs(Math.round(totalPence));
  const vat = Math.abs(Math.round(vatPence));
  if (gross <= 0 || vat <= 0 || vat >= gross) return null;
  const net = gross - vat;
  const rateBp = snapVatRateBp(Math.round((vat / net) * 10_000));
  if (rateBp === null) return null;
  // Recompute the VAT from the snapped rate over the gross amount so the
  // stored figure reconciles with the form's derivation.
  return { vatRateBp: rateBp, vatAmountPence: vatComponentOfGrossPence(gross, rateBp) };
}
