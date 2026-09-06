import type { LineItemCategory, DiscountType } from "@prisma/client";

export interface CalcLineItemInput {
  category: LineItemCategory;
  quantity: number;
  unit: string;
  unitCostPence: number | null;
  labourHours: number | null;
  labourRatePencePerHour: number | null;
  markupBp: number | null;
  isConfirmed: boolean;
}

export interface CalcConfig {
  vatRateBp: number;
  labourMarkupBp: number;
  materialMarkupBp: number;
  overheadPctBp: number;
  profitPctBp: number;
  contingencyPctBp: number;
  discountType: DiscountType;
  discountValueBp: number;
}

export interface CalcItemResult {
  category: LineItemCategory;
  quantity: number;
  unit: string;
  unitCostPence: number | null;
  amountPence: number;
  markupPence: number;
  totalPence: number;
  isConfirmed: boolean;
}

export interface CalcBreakdown {
  labourSubtotalPence: number;
  materialSubtotalPence: number;
  equipmentSubtotalPence: number;
  subcontractorSubtotalPence: number;
  travelSubtotalPence: number;
  disposalSubtotalPence: number;
  otherSubtotalPence: number;
  markupTotalPence: number;
  baseSubtotalPence: number;
  overheadPence: number;
  contingencyPence: number;
  discountPence: number;
  netSubtotalPence: number;
  profitPence: number;
  priceExclVatPence: number;
  vatRateBp: number;
  vatAmountPence: number;
  grandTotalPence: number;
  estimateProfitMarginBp: number;
  itemResults: CalcItemResult[];
}

export const CATEGORY_LABELS: Record<LineItemCategory, string> = {
  LABOUR: "Labour",
  MATERIAL: "Materials",
  EQUIPMENT: "Equipment / tools",
  SUBCONTRACTOR: "Subcontractor",
  TRAVEL: "Travel / call-out",
  DISPOSAL: "Waste / disposal",
  OTHER: "Other costs",
};

export const CATEGORY_OPTIONS = Object.keys(CATEGORY_LABELS) as LineItemCategory[];

// ---------------------------------------------------------------------------
// Invoice calculation types
// ---------------------------------------------------------------------------

export interface InvoiceCalcLineItemInput {
  quantity: number;
  unitCostPence: number | null;
  labourHours: number | null;
  labourRatePencePerHour: number | null;
  vatRateBp: number;
  isConfirmed?: boolean;
}

export interface InvoiceCalcResult {
  netSubtotalPence: number;
  vatAmountPence: number;
  grandTotalPence: number;
  cisVatWouldHaveBeenPence: number | null;
}