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
  MILEAGE: "Mileage / vehicle costs",
  CAPITAL_ALLOWANCES: "Capital allowances",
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

// ---------------------------------------------------------------------------
// HMRC Self Assessment form box groupings
// ---------------------------------------------------------------------------

export interface HmrcBox {
  box: string;
  label: string;
  codes: readonly string[];
}

// SA103S (short) — turnover under £90,000 — 9 simplified expense boxes
export const SA103S_BOXES: HmrcBox[] = [
  { box: "11", label: "Costs of goods bought for resale or goods used", codes: ["goods", "materials"] },
  { box: "12", label: "Car, van and travel expenses", codes: ["travel", "mileage"] },
  { box: "13", label: "Wages, salaries and other staff costs", codes: ["staff"] },
  { box: "14", label: "Rent, rates, power and insurance costs", codes: ["premises", "insurance"] },
  { box: "15", label: "Repairs and maintenance of property and equipment", codes: ["repairs"] },
  { box: "16", label: "Accountancy, legal and other professional fees", codes: ["legal", "subscriptions"] },
  { box: "17", label: "Interest and bank and credit card financial charges", codes: ["interest", "bankcharges"] },
  { box: "18", label: "Phone, fax, stationery and other office costs", codes: ["office", "telephone", "software"] },
  { box: "19", label: "Other allowable business expenses", codes: ["other", "clothing", "advertising", "cis", "baddebts", "depreciation", "entertainment", "capitalallowances"] },
];

// SA103F (full) — turnover £90,000+ — 14 detailed expense boxes
export const SA103F_BOXES: HmrcBox[] = [
  { box: "17", label: "Cost of goods bought for resale or goods used", codes: ["goods", "materials"] },
  { box: "18", label: "Construction industry – payments to subcontractors", codes: ["cis"] },
  { box: "19", label: "Wages, salaries and other staff costs", codes: ["staff"] },
  { box: "20", label: "Car, van and travel expenses", codes: ["travel", "mileage"] },
  { box: "21", label: "Rent, rates, power and insurance costs", codes: ["premises", "insurance"] },
  { box: "22", label: "Repairs and maintenance of property and equipment", codes: ["repairs"] },
  { box: "23", label: "Phone, fax, stationery and other office costs", codes: ["office", "telephone", "software"] },
  { box: "24", label: "Advertising and business entertainment costs", codes: ["advertising", "entertainment"] },
  { box: "25", label: "Interest on bank and other loans", codes: ["interest"] },
  { box: "26", label: "Bank, credit card and other financial charges", codes: ["bankcharges"] },
  { box: "27", label: "Irrecoverable debts written off", codes: ["baddebts"] },
  { box: "28", label: "Accountancy, legal and other professional fees", codes: ["legal", "subscriptions"] },
  { box: "29", label: "Depreciation and loss or profit on sale of assets", codes: ["depreciation", "capitalallowances"] },
  { box: "30", label: "Other business expenses", codes: ["other", "clothing"] },
];