import { mulBp, mulHoursPrice, mulQtyPrice } from "@/lib/money";
import type { InvoiceCalcLineItemInput, InvoiceCalcResult } from "./types";

/**
 * Net value of one invoice line — prefers hours × rate over qty × unit cost.
 */
export function lineSubtotalPence(li: {
  quantity: number;
  unitCostPence: number | null;
  labourHours: number | null;
  labourRatePencePerHour: number | null;
}): number {
  if (
    li.labourHours !== null &&
    li.labourHours !== undefined &&
    li.labourHours > 0 &&
    li.labourRatePencePerHour !== null &&
    li.labourRatePencePerHour !== undefined
  ) {
    return mulHoursPrice(li.labourHours, li.labourRatePencePerHour);
  }
  if (
    li.unitCostPence !== null &&
    li.unitCostPence !== undefined &&
    li.quantity > 0
  ) {
    return mulQtyPrice(li.quantity, li.unitCostPence);
  }
  return 0;
}

/**
 * Deterministic invoice totals from confirmed line items, in integer pence.
 *
 * Formula:
 *   1. per-line subtotal = labourHours × rate  OR  qty × unitCost
 *   2. per-line VAT     = subtotal × vatRateBp
 *   3. netSubtotal      = Σ confirmed subtotals
 *   4. vatAmount        = Σ confirmed per-line VAT (zeroed under CIS reverse charge)
 *   5. grandTotal       = netSubtotal + vatAmount
 */
export function computeInvoiceTotals(
  lineItems: InvoiceCalcLineItemInput[],
  opts: { vatRateBp: number; isCisReverseCharge: boolean },
): InvoiceCalcResult {
  let net = 0;
  let vatAmount = 0;
  let vatWouldHaveBeen = 0;
  for (const li of lineItems) {
    if (li.isConfirmed === false) continue;
    const sub = lineSubtotalPence(li);
    net += sub;
    const lineVat = mulBp(sub, li.vatRateBp);
    vatAmount += lineVat;
    vatWouldHaveBeen += lineVat;
  }
  if (opts.isCisReverseCharge) vatAmount = 0;
  return {
    netSubtotalPence: net,
    vatAmountPence: vatAmount,
    grandTotalPence: net + vatAmount,
    cisVatWouldHaveBeenPence: opts.isCisReverseCharge ? vatWouldHaveBeen : null,
  };
}
