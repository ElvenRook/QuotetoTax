import "server-only";

/**
 * Self Assessment computation engine.
 *
 * Aggregates income, expenses, mileage, and CIS deductions for a UK tax year
 * (6 April → 5 April) into SA103 (Short) box values.  Also provides an
 * estimated income tax + Class 4 NIC calculation.
 *
 * All amounts are integer pence — no floats.
 */
import { db } from "@/server/db";
import { getTaxYearRange, getTaxYearForDate } from "@/server/mileage";
import { getNetVatPosition } from "@/server/vat";
import {
  turnoverAmountPence,
  expenseDeductiblePence,
  reclaimableExpenseVatPence,
  vatAdjustmentFor,
} from "@/lib/calc/vat-rules";

// ---------------------------------------------------------------------------
// SA103 (Short) box mapping
// ---------------------------------------------------------------------------

export interface Sa103Box {
  boxNumber: string;
  description: string;
  amountPence: number;
}

export interface ExpenseByCategory {
  hmrcCategoryId: string;
  hmrcCategoryName: string;
  hmrcCategoryCode: string;
  amountPence: number;
}

export interface MileageBreakdown {
  totalMiles: number;
  totalAmountPence: number;
  byVehicleType: Record<string, { miles: number; amountPence: number }>;
}

export interface CisSummary {
  totalDeductionsPence: number;
  count: number;
}

/** User-provided tax adjustments for more accurate estimation. */
export interface TaxAdjustments {
  /** Employment income from PAYE (pence). */
  employmentIncomePence: number;
  /** Savings interest (pence). */
  savingsIncomePence: number;
  /** Dividend income (pence). */
  dividendsIncomePence: number;
  /** Property/rental income (pence). */
  propertyIncomePence: number;
  /** State pension income (pence). */
  statePensionPence: number;
  /** Personal pension contributions (pence) — gets 20% relief at source. */
  pensionContributionsPence: number;
  /** Marriage Allowance claimed (£1,260 = 12600p). */
  marriageAllowancePence: number;
  /** Blind Person's Allowance (boolean, adds £2,520 to PA). */
  blindPersonAllowance: boolean;
  /** Student loan repayment (pence). */
  studentLoanPence: number;
  /** Student loan plan: NONE | PLAN_1 | PLAN_2 | PLAN_4 | POSTGRAD. */
  studentLoanPlan: string;
  /** Gift Aid donations (pence) — extends basic rate band by 25%. */
  giftAidPence: number;
  /** Child benefit received (pence) — used for HICBC calculation. */
  childBenefitAmountPence: number;
  /** Tax already paid: PAYE, CIS at source (pence). */
  taxAlreadyPaidPence: number;
  /** Payments on account for this tax year (pence). */
  paymentsOnAccountPence: number;
}

export const DEFAULT_ADJUSTMENTS: TaxAdjustments = {
  employmentIncomePence: 0,
  savingsIncomePence: 0,
  dividendsIncomePence: 0,
  propertyIncomePence: 0,
  statePensionPence: 0,
  pensionContributionsPence: 0,
  marriageAllowancePence: 0,
  blindPersonAllowance: false,
  studentLoanPence: 0,
  studentLoanPlan: "NONE",
  giftAidPence: 0,
  childBenefitAmountPence: 0,
  taxAlreadyPaidPence: 0,
  paymentsOnAccountPence: 0,
};

export interface EstimatedTax {
  tradingProfitPence: number;
  personalAllowancePence: number;
  taxableIncomePence: number;
  incomeTaxPence: number;
  class2NicPence: number;
  class4NicPence: number;
  totalNicPence: number;

  // Other income breakdown
  employmentIncomePence: number;
  savingsIncomePence: number;
  dividendsIncomePence: number;
  propertyIncomePence: number;
  statePensionPence: number;

  // Adjustments
  pensionReliefPence: number;
  blindPersonAllowancePence: number;
  marriageAllowancePence: number;
  studentLoanPence: number;
  giftAidExtendPence: number;
  taxAlreadyPaidPence: number;
  paymentsOnAccountPence: number;

  // Final
  totalTaxBeforeCreditsPence: number;
  totalCreditsPence: number;
  balanceDuePence: number;

  // Band breakdown for display
  taxBreakdown: TaxBandBreakdown;

  rates: TaxYearRates;
}

export interface SelfAssessmentResult {
  taxYear: number;
  taxYearLabel: string;
  startDate: string;
  endDate: string;
  accountingMethod: string;

  // SA103 boxes
  turnoverPence: number;
  otherBusinessIncomePence: number;
  expenseCategories: ExpenseByCategory[];
  totalExpensesPence: number;
  mileage: MileageBreakdown;
  netProfitPence: number;
  cis: CisSummary;

  // VAT treatment (VAT-registered, cash basis only — see lib/calc/vat-rules)
  isVatRegistered: boolean;
  /** Signed net VAT for the year: positive = paid to HMRC (expense), negative = repayment (income). */
  vatAdjustmentPence: number;
  vatAdjustmentKind: "expense" | "income" | null;
  /** Reclaimable input VAT recorded on expenses (informational). */
  expenseVatReclaimedPence: number;

  // SA103 box list for display/export
  sa103Boxes: Sa103Box[];

  // Estimated tax (with adjustments applied)
  estimatedTax: EstimatedTax;

  // Metadata
  invoiceCount: number;
  expenseCount: number;
  mileageEntryCount: number;
}

// ---------------------------------------------------------------------------
// SA103 box definitions (Short form)
// ---------------------------------------------------------------------------

const SA103_BOX_DEFINITIONS = [
  { boxNumber: "9", description: "Turnover" },
  { boxNumber: "10.1", description: "Other business income" },
  { boxNumber: "11", description: "Office costs" },
  { boxNumber: "12", description: "Travel costs" },
  { boxNumber: "13", description: "Interest on bank and other loans" },
  { boxNumber: "14", description: "Business premises costs (rent, rates, power)" },
  { boxNumber: "15", description: "Advertising and marketing" },
  { boxNumber: "16", description: "Trade and professional subscriptions" },
  { boxNumber: "17", description: "Telephone, mobile and internet" },
  { boxNumber: "18", description: "Computer software (under 2 years)" },
  { boxNumber: "19", description: "Clothing and uniforms (safety gear only)" },
  { boxNumber: "20", description: "Staff costs (wages, NIC, pensions)" },
  { boxNumber: "21", description: "Legal and professional fees" },
  { boxNumber: "22", description: "Goods bought for resale" },
  { boxNumber: "23", description: "Raw materials and direct costs" },
  { boxNumber: "24", description: "CIS subcontractor payments" },
  { boxNumber: "25", description: "Repairs and maintenance" },
  { boxNumber: "26", description: "Bank, credit card and financial charges" },
  { boxNumber: "27", description: "Insurance" },
  { boxNumber: "28", description: "Irrecoverable debts written off" },
  { boxNumber: "29", description: "Depreciation and loss on sale of assets" },
  { boxNumber: "30", description: "Other business expenses" },
  { boxNumber: "31", description: "Mileage (simplified expenses / AMAP)" },
  { boxNumber: "32", description: "Total allowable expenses" },
  { boxNumber: "35", description: "CIS deductions" },
  { boxNumber: "36", description: "Net profit or loss" },
] as const;

/** Map HMRC category code to SA103 box number. */
const HMRC_CODE_TO_SA103_BOX: Record<string, string> = {
  office: "11",
  travel: "12",
  interest: "13",
  premises: "14",
  advertising: "15",
  subscriptions: "16",
  telephone: "17",
  software: "18",
  clothing: "19",
  staff: "20",
  legal: "21",
  goods: "22",
  materials: "23",
  cis: "24",
  repairs: "25",
  bankcharges: "26",
  insurance: "27",
  baddebts: "28",
  depreciation: "29",
  other: "30",
  mileage: "31",
};

// ---------------------------------------------------------------------------
// HMRC tax rates by year (2021/22 → 2025/26)
// All amounts in pence. Rates as percentages.
// ---------------------------------------------------------------------------

interface TaxYearRates {
  personalAllowance: number;
  basicRate: number;
  higherRate: number;
  additionalRate: number;
  dividendBasicRate: number;
  dividendHigherRate: number;
  dividendAdditionalRate: number;
  dividendAllowance: number;
  savingsStartRate: number;
  savingsBasicRate: number;
  savingsAllowanceBasic: number;
  savingsAllowanceHigher: number;
  savingsAllowanceAdditional: number;
  basicThreshold: number;
  higherThreshold: number;
  additionalThreshold: number;
  paTaperThreshold: number;
  class2WeeklyPence: number;
  class2ThresholdPence: number;
  class4Lower: number;
  class4Upper: number;
  class4Rate: number;
  class4HigherRate: number;
  marriageAllowance: number;
  blindPersonAllowance: number;
  pensionReliefRate: number;
  giftAidExtendRate: number;
  studentLoanPlan1: { rate: number; threshold: number };
  studentLoanPlan2: { rate: number; threshold: number };
  studentLoanPlan4: { rate: number; threshold: number };
  studentLoanPostgrad: { rate: number; threshold: number };
}

const TAX_RATES: Record<number, TaxYearRates> = {
  // 2021/22 (6 Apr 2021 – 5 Apr 2022)
  2022: {
    personalAllowance: 12_570 * 100,
    basicRate: 20,
    higherRate: 40,
    additionalRate: 45,
    dividendBasicRate: 7.5,
    dividendHigherRate: 32.5,
    dividendAdditionalRate: 38.1,
    dividendAllowance: 2_000 * 100,
    savingsStartRate: 0,
    savingsBasicRate: 20,
    savingsAllowanceBasic: 1_000 * 100,
    savingsAllowanceHigher: 500 * 100,
    savingsAllowanceAdditional: 0,
    basicThreshold: 50_270 * 100,
    higherThreshold: 150_000 * 100,
    additionalThreshold: 150_000 * 100,
    paTaperThreshold: 100_000 * 100,
    class2WeeklyPence: 3.05,
    class2ThresholdPence: 9_568 * 100,
    class4Lower: 9_568 * 100,
    class4Upper: 50_270 * 100,
    class4Rate: 9,
    class4HigherRate: 2,
    marriageAllowance: 1_260 * 100,
    blindPersonAllowance: 2_520 * 100,
    pensionReliefRate: 20,
    giftAidExtendRate: 25,
    studentLoanPlan1: { rate: 9, threshold: 19_895 * 100 },
    studentLoanPlan2: { rate: 9, threshold: 27_295 * 100 },
    studentLoanPlan4: { rate: 9, threshold: 25_000 * 100 },
    studentLoanPostgrad: { rate: 6, threshold: 21_000 * 100 },
  },
  // 2022/23 (6 Apr 2022 – 5 Apr 2023) — H&SC Levy blended NIC rates
  2023: {
    personalAllowance: 12_570 * 100,
    basicRate: 20,
    higherRate: 40,
    additionalRate: 45,
    dividendBasicRate: 8.75,
    dividendHigherRate: 33.75,
    dividendAdditionalRate: 39.35,
    dividendAllowance: 2_000 * 100,
    savingsStartRate: 0,
    savingsBasicRate: 20,
    savingsAllowanceBasic: 1_000 * 100,
    savingsAllowanceHigher: 500 * 100,
    savingsAllowanceAdditional: 0,
    basicThreshold: 50_270 * 100,
    higherThreshold: 150_000 * 100,
    additionalThreshold: 150_000 * 100,
    paTaperThreshold: 100_000 * 100,
    class2WeeklyPence: 3.15,
    class2ThresholdPence: 11_908 * 100, // blended LPL
    class4Lower: 11_908 * 100,
    class4Upper: 50_270 * 100,
    class4Rate: 9.73, // blended rate (9% + 1.25% H&SC Levy Apr–Nov, then reverted)
    class4HigherRate: 2.73,
    marriageAllowance: 1_260 * 100,
    blindPersonAllowance: 2_520 * 100,
    pensionReliefRate: 20,
    giftAidExtendRate: 25,
    studentLoanPlan1: { rate: 9, threshold: 20_195 * 100 },
    studentLoanPlan2: { rate: 9, threshold: 27_295 * 100 },
    studentLoanPlan4: { rate: 9, threshold: 25_375 * 100 },
    studentLoanPostgrad: { rate: 6, threshold: 21_000 * 100 },
  },
  // 2023/24 (6 Apr 2023 – 5 Apr 2024) — additional rate threshold drops to £125,140
  2024: {
    personalAllowance: 12_570 * 100,
    basicRate: 20,
    higherRate: 40,
    additionalRate: 45,
    dividendBasicRate: 8.75,
    dividendHigherRate: 33.75,
    dividendAdditionalRate: 39.35,
    dividendAllowance: 1_000 * 100,
    savingsStartRate: 0,
    savingsBasicRate: 20,
    savingsAllowanceBasic: 1_000 * 100,
    savingsAllowanceHigher: 500 * 100,
    savingsAllowanceAdditional: 0,
    basicThreshold: 50_270 * 100,
    higherThreshold: 125_140 * 100,
    additionalThreshold: 125_140 * 100,
    paTaperThreshold: 100_000 * 100,
    class2WeeklyPence: 3.45,
    class2ThresholdPence: 12_570 * 100,
    class4Lower: 12_570 * 100,
    class4Upper: 50_270 * 100,
    class4Rate: 9,
    class4HigherRate: 2,
    marriageAllowance: 1_260 * 100,
    blindPersonAllowance: 2_520 * 100,
    pensionReliefRate: 20,
    giftAidExtendRate: 25,
    studentLoanPlan1: { rate: 9, threshold: 22_015 * 100 },
    studentLoanPlan2: { rate: 9, threshold: 27_295 * 100 },
    studentLoanPlan4: { rate: 9, threshold: 27_660 * 100 },
    studentLoanPostgrad: { rate: 6, threshold: 21_000 * 100 },
  },
  // 2024/25 (6 Apr 2024 – 5 Apr 2025) — Class 4 cut to 6%, dividend allowance halved
  2025: {
    personalAllowance: 12_570 * 100,
    basicRate: 20,
    higherRate: 40,
    additionalRate: 45,
    dividendBasicRate: 8.75,
    dividendHigherRate: 33.75,
    dividendAdditionalRate: 39.35,
    dividendAllowance: 500 * 100,
    savingsStartRate: 0,
    savingsBasicRate: 20,
    savingsAllowanceBasic: 1_000 * 100,
    savingsAllowanceHigher: 500 * 100,
    savingsAllowanceAdditional: 0,
    basicThreshold: 50_270 * 100,
    higherThreshold: 125_140 * 100,
    additionalThreshold: 125_140 * 100,
    paTaperThreshold: 100_000 * 100,
    class2WeeklyPence: 0, // abolished from April 2024
    class2ThresholdPence: 12_570 * 100, // SPT for reference
    class4Lower: 12_570 * 100,
    class4Upper: 50_270 * 100,
    class4Rate: 6,
    class4HigherRate: 2,
    marriageAllowance: 1_260 * 100,
    blindPersonAllowance: 2_520 * 100,
    pensionReliefRate: 20,
    giftAidExtendRate: 25,
    studentLoanPlan1: { rate: 9, threshold: 24_990 * 100 },
    studentLoanPlan2: { rate: 9, threshold: 27_295 * 100 },
    studentLoanPlan4: { rate: 9, threshold: 31_395 * 100 },
    studentLoanPostgrad: { rate: 6, threshold: 21_000 * 100 },
  },
  // 2025/26 (6 Apr 2025 – 5 Apr 2026) — Plan 2 threshold unfreezes
  2026: {
    personalAllowance: 12_570 * 100,
    basicRate: 20,
    higherRate: 40,
    additionalRate: 45,
    dividendBasicRate: 8.75,
    dividendHigherRate: 33.75,
    dividendAdditionalRate: 39.35,
    dividendAllowance: 500 * 100,
    savingsStartRate: 0,
    savingsBasicRate: 20,
    savingsAllowanceBasic: 1_000 * 100,
    savingsAllowanceHigher: 500 * 100,
    savingsAllowanceAdditional: 0,
    basicThreshold: 50_270 * 100,
    higherThreshold: 125_140 * 100,
    additionalThreshold: 125_140 * 100,
    paTaperThreshold: 100_000 * 100,
    class2WeeklyPence: 0,
    class2ThresholdPence: 12_570 * 100,
    class4Lower: 12_570 * 100,
    class4Upper: 50_270 * 100,
    class4Rate: 6,
    class4HigherRate: 2,
    marriageAllowance: 1_260 * 100,
    blindPersonAllowance: 2_520 * 100,
    pensionReliefRate: 20,
    giftAidExtendRate: 25,
    studentLoanPlan1: { rate: 9, threshold: 26_065 * 100 },
    studentLoanPlan2: { rate: 9, threshold: 28_470 * 100 },
    studentLoanPlan4: { rate: 9, threshold: 32_745 * 100 },
    studentLoanPostgrad: { rate: 6, threshold: 21_000 * 100 },
  },
  // 2026/27 (6 Apr 2026 – 5 Apr 2027) — thresholds frozen, student loan uprated
  2027: {
    personalAllowance: 12_570 * 100,
    basicRate: 20,
    higherRate: 40,
    additionalRate: 45,
    dividendBasicRate: 8.75,
    dividendHigherRate: 33.75,
    dividendAdditionalRate: 39.35,
    dividendAllowance: 500 * 100,
    savingsStartRate: 0,
    savingsBasicRate: 20,
    savingsAllowanceBasic: 1_000 * 100,
    savingsAllowanceHigher: 500 * 100,
    savingsAllowanceAdditional: 0,
    basicThreshold: 50_270 * 100,
    higherThreshold: 125_140 * 100,
    additionalThreshold: 125_140 * 100,
    paTaperThreshold: 100_000 * 100,
    class2WeeklyPence: 0,
    class2ThresholdPence: 12_570 * 100,
    class4Lower: 12_570 * 100,
    class4Upper: 50_270 * 100,
    class4Rate: 6,
    class4HigherRate: 2,
    marriageAllowance: 1_260 * 100,
    blindPersonAllowance: 2_520 * 100,
    pensionReliefRate: 20,
    giftAidExtendRate: 25,
    studentLoanPlan1: { rate: 9, threshold: 27_285 * 100 },
    studentLoanPlan2: { rate: 9, threshold: 29_765 * 100 },
    studentLoanPlan4: { rate: 9, threshold: 34_165 * 100 },
    studentLoanPostgrad: { rate: 6, threshold: 21_000 * 100 },
  },
};

/** Get the applicable tax rates for a given tax year. Falls back to latest known year. */
export function getTaxRates(taxYear: number): TaxYearRates {
  if (TAX_RATES[taxYear]) return TAX_RATES[taxYear];
  // Fall back to the latest known year
  const latestYear = Math.max(...Object.keys(TAX_RATES).map(Number));
  return TAX_RATES[latestYear];
}

// ---------------------------------------------------------------------------
// Student loan plan lookup
// ---------------------------------------------------------------------------

function getStudentLoanRate(rates: TaxYearRates, plan: string): { rate: number; threshold: number } {
  switch (plan) {
    case "PLAN_1": return rates.studentLoanPlan1;
    case "PLAN_2": return rates.studentLoanPlan2;
    case "PLAN_4": return rates.studentLoanPlan4;
    case "POSTGRAD": return rates.studentLoanPostgrad;
    default: return { rate: 0, threshold: Infinity };
  }
}

// ---------------------------------------------------------------------------
// Band breakdown (for display)
// ---------------------------------------------------------------------------

export interface TaxBandBreakdown {
  nonSavingsBasicPence: number;
  nonSavingsHigherPence: number;
  nonSavingsAdditionalPence: number;
  savingsBasicPence: number;
  savingsHigherPence: number;
  savingsAdditionalPence: number;
  dividendBasicPence: number;
  dividendHigherPence: number;
  dividendAdditionalPence: number;
}

// ---------------------------------------------------------------------------
// Pure computation helpers (testable without DB)
// ---------------------------------------------------------------------------

/** Calculate estimated tax from trading profit with optional adjustments. */
export function calculateEstimatedTax(
  tradingProfitPence: number,
  taxYear: number,
  adjustments?: Partial<TaxAdjustments>,
): EstimatedTax {
  const rates = getTaxRates(taxYear);
  const adj = { ...DEFAULT_ADJUSTMENTS, ...adjustments };

  if (tradingProfitPence <= 0 && adj.employmentIncomePence <= 0) {
    return {
      tradingProfitPence,
      personalAllowancePence: 0,
      taxableIncomePence: 0,
      incomeTaxPence: 0,
      class2NicPence: 0,
      class4NicPence: 0,
      totalNicPence: 0,
      employmentIncomePence: adj.employmentIncomePence,
      savingsIncomePence: adj.savingsIncomePence,
      dividendsIncomePence: adj.dividendsIncomePence,
      propertyIncomePence: adj.propertyIncomePence,
      statePensionPence: adj.statePensionPence,
      pensionReliefPence: 0,
      blindPersonAllowancePence: 0,
      marriageAllowancePence: 0,
      studentLoanPence: adj.studentLoanPence,
      giftAidExtendPence: 0,
      taxAlreadyPaidPence: adj.taxAlreadyPaidPence,
      paymentsOnAccountPence: adj.paymentsOnAccountPence,
      totalTaxBeforeCreditsPence: 0,
      totalCreditsPence: 0,
      balanceDuePence: 0,
      taxBreakdown: { nonSavingsBasicPence: 0, nonSavingsHigherPence: 0, nonSavingsAdditionalPence: 0, savingsBasicPence: 0, savingsHigherPence: 0, savingsAdditionalPence: 0, dividendBasicPence: 0, dividendHigherPence: 0, dividendAdditionalPence: 0 },
      rates,
    };
  }

  // --- Total non-savings/non-dividend income ---
  const totalNonSavingsIncome = tradingProfitPence + adj.employmentIncomePence + adj.propertyIncomePence + adj.statePensionPence;

  // --- Gift Aid: extends basic rate band by the full gross donation amount ---
  const giftAidGrossPence = Math.round((adj.giftAidPence * 100) / 80);
  const giftAidExtendPence = giftAidGrossPence;

  // --- Extended basic rate band (includes Gift Aid extension) ---
  const extendedBasicBand = (rates.basicThreshold - rates.personalAllowance) + giftAidExtendPence;

  // --- Personal Allowance ---
  let personalAllowance = rates.personalAllowance;

  // Blind Person's Allowance: adds to PA
  const blindPersonAllowancePence = adj.blindPersonAllowance ? rates.blindPersonAllowance : 0;
  personalAllowance += blindPersonAllowancePence;

  // --- Adjusted Net Income for PA taper ---
  // ANI = total income - pension relief - gift aid gross-up
  const pensionGrossPence = adj.pensionContributionsPence > 0
    ? Math.round((adj.pensionContributionsPence * 100) / 80)
    : 0;
  const ani = totalNonSavingsIncome - pensionGrossPence - giftAidGrossPence;

  // PA tapers by £1 for every £2 of ANI above £100,000
  if (ani > rates.paTaperThreshold) {
    const taperAmount = Math.floor((ani - rates.paTaperThreshold) / 2);
    personalAllowance = Math.max(0, personalAllowance - taperAmount);
  }

  // --- Marriage Allowance ---
  const marriageAllowance = adj.marriageAllowancePence > 0 ? rates.marriageAllowance : 0;

  // --- Effective non-savings income after personal allowance + marriage allowance ---
  const effectiveNonSavings = Math.max(0, totalNonSavingsIncome - personalAllowance - marriageAllowance);

  // --- Income tax on non-savings income (with band breakdown) ---
  let incomeTaxNonSavings = 0;
  const nonSavingsBasicPence = Math.min(effectiveNonSavings, extendedBasicBand);
  const nonSavingsHigherPence = Math.min(
    Math.max(0, effectiveNonSavings - extendedBasicBand),
    rates.higherThreshold - rates.basicThreshold,
  );
  const nonSavingsAdditionalPence = Math.max(0, effectiveNonSavings - extendedBasicBand - (rates.higherThreshold - rates.basicThreshold));
  incomeTaxNonSavings = Math.round(
    (nonSavingsBasicPence * rates.basicRate) / 100 +
    (nonSavingsHigherPence * rates.higherRate) / 100 +
    (nonSavingsAdditionalPence * rates.additionalRate) / 100,
  );

  // --- Tax on savings income ---
  let incomeTaxSavings = 0;
  let savingsBasicPence = 0;
  let savingsHigherPence = 0;
  let savingsAdditionalPence = 0;
  if (adj.savingsIncomePence > 0) {
    let savingsAllowance: number;
    if (totalNonSavingsIncome <= rates.basicThreshold) {
      savingsAllowance = rates.savingsAllowanceBasic;
    } else if (totalNonSavingsIncome <= rates.higherThreshold) {
      savingsAllowance = rates.savingsAllowanceHigher;
    } else {
      savingsAllowance = rates.savingsAllowanceAdditional;
    }
    const taxableSavings = Math.max(0, adj.savingsIncomePence - savingsAllowance);
    if (taxableSavings > 0) {
      const nonSavingsUsedBands = effectiveNonSavings;
      const remainingBasic = Math.max(0, extendedBasicBand - nonSavingsUsedBands);
      const remainingHigher = Math.max(0, (rates.higherThreshold - rates.basicThreshold) - Math.max(0, nonSavingsUsedBands - extendedBasicBand));

      savingsBasicPence = Math.min(taxableSavings, remainingBasic);
      savingsHigherPence = Math.min(Math.max(0, taxableSavings - savingsBasicPence), remainingHigher);
      savingsAdditionalPence = Math.max(0, taxableSavings - savingsBasicPence - savingsHigherPence);

      incomeTaxSavings = Math.round(
        (savingsBasicPence * rates.basicRate) / 100 +
        (savingsHigherPence * rates.higherRate) / 100 +
        (savingsAdditionalPence * rates.additionalRate) / 100,
      );
    }
  }

  // --- Tax on dividend income ---
  let incomeTaxDividends = 0;
  let dividendBasicPence = 0;
  let dividendHigherPence = 0;
  let dividendAdditionalPence = 0;
  if (adj.dividendsIncomePence > 0) {
    const taxableDividends = Math.max(0, adj.dividendsIncomePence - rates.dividendAllowance);
    if (taxableDividends > 0) {
      const totalNonSavingsPlusSavings = effectiveNonSavings + adj.savingsIncomePence;
      const remainingBasicForDiv = Math.max(0, extendedBasicBand - totalNonSavingsPlusSavings);
      const remainingHigherForDiv = Math.max(0, (rates.higherThreshold - rates.basicThreshold) - Math.max(0, totalNonSavingsPlusSavings - extendedBasicBand));

      dividendBasicPence = Math.min(taxableDividends, remainingBasicForDiv);
      dividendHigherPence = Math.min(Math.max(0, taxableDividends - dividendBasicPence), remainingHigherForDiv);
      dividendAdditionalPence = Math.max(0, taxableDividends - dividendBasicPence - dividendHigherPence);

      incomeTaxDividends = Math.round(
        (dividendBasicPence * rates.dividendBasicRate) / 100 +
        (dividendHigherPence * rates.dividendHigherRate) / 100 +
        (dividendAdditionalPence * rates.dividendAdditionalRate) / 100,
      );
    }
  }

  const incomeTaxPence = incomeTaxNonSavings + incomeTaxSavings + incomeTaxDividends;

  // --- Pension relief: additional relief for higher/additional rate taxpayers ---
  let pensionReliefPence = 0;
  if (adj.pensionContributionsPence > 0) {
    if (effectiveNonSavings > extendedBasicBand) {
      if (effectiveNonSavings > rates.higherThreshold) {
        pensionReliefPence = Math.round((pensionGrossPence * 25) / 100);
      } else {
        pensionReliefPence = Math.round((pensionGrossPence * 20) / 100);
      }
    }
  }

  // --- Class 2 NIC ---
  const class2Nic = tradingProfitPence >= rates.class2ThresholdPence
    ? rates.class2WeeklyPence * 52
    : 0;

  // --- Class 4 NIC ---
  let class4Nic = 0;
  if (tradingProfitPence > rates.class4Lower) {
    const nicBase = tradingProfitPence - rates.class4Lower;
    const standardPortion = Math.min(nicBase, rates.class4Upper - rates.class4Lower);
    const higherPortion = Math.max(0, nicBase - (rates.class4Upper - rates.class4Lower));
    class4Nic = Math.round(
      (standardPortion * rates.class4Rate) / 100 + (higherPortion * rates.class4HigherRate) / 100,
    );
  }

  const totalNicPence = class2Nic + class4Nic;

  // --- Student loan (plan-aware) ---
  let studentLoan = adj.studentLoanPence;
  const plan = adj.studentLoanPlan ?? "NONE";
  if (studentLoan === 0 && plan !== "NONE") {
    const { rate, threshold } = getStudentLoanRate(rates, plan);
    if (totalNonSavingsIncome > threshold) {
      studentLoan = Math.round(((totalNonSavingsIncome - threshold) * rate) / 100);
    }
  }

  // --- High Income Child Benefit Charge (HICBC) ---
  let hicbcCharge = 0;
  if (adj.childBenefitAmountPence > 0 && totalNonSavingsIncome > 60_000 * 100) {
    const excess = totalNonSavingsIncome - 60_000 * 100;
    const clawbackRate = Math.min(1, excess / (200 * 100)); // 1% per £200, capped at 100%
    hicbcCharge = Math.round(adj.childBenefitAmountPence * clawbackRate);
  }

  // --- Total tax before credits ---
  const totalTaxBeforeCredits = incomeTaxPence + totalNicPence + studentLoan + hicbcCharge;

  // --- Credits: pension relief + tax already paid + payments on account ---
  const totalCredits = pensionReliefPence + adj.taxAlreadyPaidPence + adj.paymentsOnAccountPence;

  // --- Balance due (negative = refund owed) ---
  const balanceDue = totalTaxBeforeCredits - totalCredits;

  return {
    tradingProfitPence,
    personalAllowancePence: personalAllowance,
    taxableIncomePence: effectiveNonSavings,
    incomeTaxPence,
    class2NicPence: class2Nic,
    class4NicPence: class4Nic,
    totalNicPence,
    employmentIncomePence: adj.employmentIncomePence,
    savingsIncomePence: adj.savingsIncomePence,
    dividendsIncomePence: adj.dividendsIncomePence,
    propertyIncomePence: adj.propertyIncomePence,
    statePensionPence: adj.statePensionPence,
    pensionReliefPence,
    blindPersonAllowancePence,
    marriageAllowancePence: marriageAllowance,
    studentLoanPence: studentLoan,
    giftAidExtendPence: giftAidExtendPence,
    taxAlreadyPaidPence: adj.taxAlreadyPaidPence,
    paymentsOnAccountPence: adj.paymentsOnAccountPence,
    totalTaxBeforeCreditsPence: totalTaxBeforeCredits,
    totalCreditsPence: totalCredits,
    balanceDuePence: balanceDue,
    taxBreakdown: {
      nonSavingsBasicPence,
      nonSavingsHigherPence,
      nonSavingsAdditionalPence,
      savingsBasicPence,
      savingsHigherPence,
      savingsAdditionalPence,
      dividendBasicPence,
      dividendHigherPence,
      dividendAdditionalPence,
    },
    rates,
  };
}

// ---------------------------------------------------------------------------
// DB-backed aggregation
// ---------------------------------------------------------------------------

/**
 * Build the full Self Assessment summary for a tax year.
 *
 * @param ownerId - The authenticated user's ID
 * @param taxYear - UK tax year number (e.g. 2026 for 2025/26)
 * @param accountingMethod - "cash" (paidAt) or "accruals" (issuedAt)
 * @param adjustments - Optional tax adjustments (other income, pension, payments, etc.)
 */
export async function buildSelfAssessment(
  businessId: string,
  taxYear: number,
  accountingMethod: string,
  adjustments?: Partial<TaxAdjustments>,
): Promise<SelfAssessmentResult> {
  const { start, end } = getTaxYearRange(taxYear);
  const taxYearLabel = `${taxYear - 1}/${String(taxYear).slice(2)}`;

  // Use the same date field as the quarterly engine
  const dateField = accountingMethod === "cash" ? "paidAt" : "issuedAt";

  // VAT registration gates the cash-basis net-VAT adjustment (box 30/16).
  const settings = await db.businessSettings.findUnique({
    where: { businessId },
    select: { isVatRegistered: true },
  });
  const isVatRegistered = settings?.isVatRegistered ?? false;

  // 1. Query paid invoices (income) — dated by the accounting basis.
  //    Basis-aware amount: cash counts the gross (VAT-inclusive) total;
  //    accruals counts net of recoverable VAT (HMRC SA103 notes).
  const invoices = await db.invoice.findMany({
    where: {
      businessId,
      type: "INVOICE",
      status: { notIn: ["VOID", "DRAFT"] },
      [dateField]: { gte: start, lte: end },
    },
    select: {
      id: true,
      grandTotalPence: true,
      vatAmountPence: true,
      sourceQuotationId: true,
    },
  });

  // 2. Query credit notes (reduce income). Always dated by issue: a credit
  //    note can only be raised against an already-PAID invoice and payments
  //    cannot be recorded against it (invoices-payments.ts), so issue date
  //    is the cash-out date. Filtering on paidAt under cash basis silently
  //    dropped every credit note from turnover.
  const creditNotes = await db.invoice.findMany({
    where: {
      businessId,
      type: "CREDIT_NOTE",
      status: { notIn: ["VOID"] },
      issuedAt: { gte: start, lte: end },
    },
    select: {
      id: true,
      grandTotalPence: true,
      vatAmountPence: true,
    },
  });

  const turnoverPence =
    invoices.reduce((sum, inv) => sum + turnoverAmountPence(inv, accountingMethod), 0) -
    creditNotes.reduce((sum, cn) => sum + turnoverAmountPence(cn, accountingMethod), 0);

  // 3. Query expenses by HMRC category (via TaxQuarter)
  const taxQuarters = await db.taxQuarter.findMany({
    where: { businessId, taxYear },
    select: { id: true },
  });

  const taxQuarterIds = taxQuarters.map((tq) => tq.id);

  const allExpenses = await db.businessExpense.findMany({
    where: taxQuarterIds.length > 0 ? { taxQuarterId: { in: taxQuarterIds } } : { id: "__none__" },
    select: {
      amountPence: true,
      vatAmountPence: true,
      isVatReclaimable: true,
      hmrcCategoryId: true,
      hmrcCategory: { select: { id: true, name: true, code: true } },
    },
  });

  // Aggregate expenses by HMRC category using the basis-aware deductible
  // amount (cash: gross; accruals: net of recoverable VAT).
  let expenseVatReclaimedPence = 0;
  const expByCategory = new Map<string, { name: string; code: string; amount: number }>();
  for (const exp of allExpenses) {
    expenseVatReclaimedPence += reclaimableExpenseVatPence(exp);
    const existing = expByCategory.get(exp.hmrcCategoryId);
    const amt = expenseDeductiblePence(exp, accountingMethod);
    if (existing) {
      existing.amount += amt;
    } else {
      expByCategory.set(exp.hmrcCategoryId, {
        name: exp.hmrcCategory.name,
        code: exp.hmrcCategory.code,
        amount: amt,
      });
    }
  }

  const expenseCategories: ExpenseByCategory[] = [...expByCategory.entries()]
    .map(([catId, data]) => ({
      hmrcCategoryId: catId,
      hmrcCategoryName: data.name,
      hmrcCategoryCode: data.code,
      amountPence: data.amount,
    }))
    .sort((a, b) => a.hmrcCategoryCode.localeCompare(b.hmrcCategoryCode));

  const expenseTotalPence = expenseCategories.reduce((s, c) => s + c.amountPence, 0);

  // 4. Query mileage logs for the tax year
  const mileageLogs = await db.mileageLog.findMany({
    where: {
      businessId,
      date: { gte: start, lte: end },
    },
    select: {
      distanceMiles: true,
      amountPence: true,
      vehicleType: true,
    },
  });

  let totalMiles = 0;
  let totalMileageAmountPence = 0;
  const byVehicleType: Record<string, { miles: number; amountPence: number }> = {};

  for (const log of mileageLogs) {
    totalMiles += log.distanceMiles;
    totalMileageAmountPence += Number(log.amountPence);

    const vt = log.vehicleType;
    if (!byVehicleType[vt]) {
      byVehicleType[vt] = { miles: 0, amountPence: 0 };
    }
    byVehicleType[vt].miles += log.distanceMiles;
    byVehicleType[vt].amountPence += Number(log.amountPence);
  }

  const mileage: MileageBreakdown = {
    totalMiles,
    totalAmountPence: totalMileageAmountPence,
    byVehicleType,
  };

  // 5. Query CIS deductions for the tax year
  const cisDeductions = await db.cisDeduction.findMany({
    where: {
      businessId,
      deductionDate: { gte: start, lte: end },
    },
    select: {
      amountPence: true,
    },
  });

  const cis: CisSummary = {
    totalDeductionsPence: cisDeductions.reduce((sum, d) => sum + Number(d.amountPence), 0),
    count: cisDeductions.length,
  };

  // 6. Net VAT position (VAT-registered, cash basis only). HMRC: under the
  //    cash basis income and expenses include VAT, then the net VAT paid to
  //    HMRC is deducted as an other business expense (box 30) and a net
  //    repayment is added as other business income (box 16). Accruals
  //    excludes VAT from the P&L entirely. Uses the same aggregation as the
  //    VAT page so box 30 always matches the net VAT due figure.
  let vatAdjustmentPence = 0;
  let vatAdjustmentKind: "expense" | "income" | null = null;
  let vatExpensePence = 0;
  let vatIncomePence = 0;
  if (accountingMethod === "cash" && isVatRegistered) {
    const netVat = await getNetVatPosition(businessId, start, end);
    const adj = vatAdjustmentFor(netVat.netVatDuePence);
    vatAdjustmentPence = adj.amountPence;
    vatAdjustmentKind = adj.kind;
    vatExpensePence = adj.expensePence;
    vatIncomePence = adj.incomePence;
  }

  // Total allowable expenses include the net VAT paid (it lives in box 30).
  const totalExpensesPence = expenseTotalPence + vatExpensePence;

  // 7. Compute net profit (turnover + other income − expenses − mileage)
  const netProfitPence = turnoverPence + vatIncomePence - totalExpensesPence - mileage.totalAmountPence;

  // 8. Build SA103 box values
  const sa103Boxes: Sa103Box[] = [];

  // Box 9: Turnover
  sa103Boxes.push({ boxNumber: "9", description: "Turnover", amountPence: turnoverPence });

  // Box 10.1: Other business income (net VAT repayment from HMRC, cash basis)
  sa103Boxes.push({ boxNumber: "10.1", description: "Other business income", amountPence: vatIncomePence });

  // Expense boxes (11-30)
  for (const def of SA103_BOX_DEFINITIONS) {
    if (def.boxNumber.startsWith("1") || def.boxNumber.startsWith("2") || def.boxNumber === "30") {
      // Find the expense category that maps to this box
      const exp = expenseCategories.find((e) => {
        const boxNum = HMRC_CODE_TO_SA103_BOX[e.hmrcCategoryCode];
        return boxNum === def.boxNumber;
      });
      if (exp) {
        sa103Boxes.push({ boxNumber: def.boxNumber, description: def.description, amountPence: exp.amountPence });
      }
    }
  }

  // Box 30 also carries the net VAT paid to HMRC (SA103F: "net VAT payments"
  // are included in Other business expenses).
  if (vatExpensePence > 0) {
    const box30 = sa103Boxes.find((b) => b.boxNumber === "30");
    if (box30) {
      box30.amountPence += vatExpensePence;
    } else {
      sa103Boxes.push({
        boxNumber: "30",
        description: "Other business expenses",
        amountPence: vatExpensePence,
      });
    }
  }

  // Box 31: Mileage (simplified expenses / AMAP)
  sa103Boxes.push({ boxNumber: "31", description: "Mileage (simplified expenses / AMAP)", amountPence: mileage.totalAmountPence });

  // Box 32: Total allowable expenses
  sa103Boxes.push({ boxNumber: "32", description: "Total allowable expenses", amountPence: totalExpensesPence + mileage.totalAmountPence });

  // Box 35: CIS deductions
  sa103Boxes.push({ boxNumber: "35", description: "CIS deductions", amountPence: cis.totalDeductionsPence });

  // Box 36: Net profit or loss
  sa103Boxes.push({ boxNumber: "36", description: "Net profit or loss", amountPence: netProfitPence });

  // 9. Estimated tax (based on net profit, with user-provided adjustments)
  const estimatedTax = calculateEstimatedTax(netProfitPence, taxYear, adjustments);

  return {
    taxYear,
    taxYearLabel,
    startDate: start.toISOString(),
    endDate: end.toISOString(),
    accountingMethod,
    turnoverPence,
    otherBusinessIncomePence: vatIncomePence,
    expenseCategories,
    totalExpensesPence,
    mileage,
    netProfitPence,
    cis,
    isVatRegistered,
    vatAdjustmentPence,
    vatAdjustmentKind,
    expenseVatReclaimedPence,
    sa103Boxes,
    estimatedTax,
    invoiceCount: invoices.length,
    expenseCount: allExpenses.length,
    mileageEntryCount: mileageLogs.length,
  };
}

// ---------------------------------------------------------------------------
// CSV export for accountant handoff
// ---------------------------------------------------------------------------

import { penceToDecimalString as penceToPounds } from "@/lib/money";
import { csvEscape as escapeCsv } from "@/lib/csv";


/**
 * Generate a CSV of SA103 box values for the accountant.
 */
export function exportSelfAssessmentCsv(sa: SelfAssessmentResult): string {
  const rows: string[][] = [];

  // Header
  rows.push(["SA103 Box", "Description", "Amount (£)"]);

  // Tax year info
  rows.push(["", `Tax Year: ${sa.taxYearLabel}`, ""]);
  rows.push(["", `Period: ${sa.startDate.split("T")[0]} to ${sa.endDate.split("T")[0]}`, ""]);
  rows.push(["", `Accounting: ${sa.accountingMethod === "cash" ? "Cash basis" : "Accruals basis"}`, ""]);
  rows.push(["", "", ""]);

  // SA103 boxes
  for (const box of sa.sa103Boxes) {
    rows.push([box.boxNumber, box.description, penceToPounds(box.amountPence)]);
  }

  rows.push(["", "", ""]);

  // Expense breakdown
  rows.push(["", "EXPENSE BREAKDOWN BY HMRC CATEGORY", ""]);
  for (const exp of sa.expenseCategories) {
    rows.push(["", exp.hmrcCategoryName, penceToPounds(exp.amountPence)]);
  }
  if (sa.mileage.totalAmountPence > 0) {
    rows.push(["", "Mileage (AMAP)", penceToPounds(sa.mileage.totalAmountPence)]);
  }

  rows.push(["", "", ""]);

  // Mileage breakdown
  rows.push(["", "MILEAGE BREAKDOWN", ""]);
  rows.push(["", `Total miles: ${sa.mileage.totalMiles.toFixed(1)}`, ""]);
  for (const [vt, data] of Object.entries(sa.mileage.byVehicleType)) {
    rows.push(["", `  ${vt}: ${data.miles.toFixed(1)} miles`, penceToPounds(data.amountPence)]);
  }

  rows.push(["", "", ""]);

  // CIS
  if (sa.cis.count > 0) {
    rows.push(["", "CIS DEDUCTIONS", ""]);
    rows.push(["", `${sa.cis.count} deduction(s)`, penceToPounds(sa.cis.totalDeductionsPence)]);
    rows.push(["", "", ""]);
  }

  // Estimated tax
  const et = sa.estimatedTax;
  const hasOtherIncome = et.employmentIncomePence > 0 || et.savingsIncomePence > 0 || et.dividendsIncomePence > 0 || et.propertyIncomePence > 0;
  rows.push(["", "TAX ESTIMATE", ""]);
  rows.push(["", "Trading profit", penceToPounds(et.tradingProfitPence)]);
  if (hasOtherIncome) {
    if (et.employmentIncomePence > 0) rows.push(["", "Employment income", penceToPounds(et.employmentIncomePence)]);
    if (et.savingsIncomePence > 0) rows.push(["", "Savings interest", penceToPounds(et.savingsIncomePence)]);
    if (et.dividendsIncomePence > 0) rows.push(["", "Dividend income", penceToPounds(et.dividendsIncomePence)]);
    if (et.propertyIncomePence > 0) rows.push(["", "Property income", penceToPounds(et.propertyIncomePence)]);
  }
  rows.push(["", "Personal allowance", penceToPounds(-et.personalAllowancePence)]);
  if (et.marriageAllowancePence > 0) rows.push(["", "Marriage Allowance", penceToPounds(-et.marriageAllowancePence)]);
  rows.push(["", "Taxable income", penceToPounds(et.taxableIncomePence)]);
  rows.push(["", "", ""]);
  rows.push(["", "Income Tax", penceToPounds(et.incomeTaxPence)]);
  rows.push(["", "Class 2 NIC (abolished from April 2024)", penceToPounds(0)]);
  rows.push(["", `Class 4 NIC (${et.rates.class4Rate}% / ${et.rates.class4HigherRate}% higher)`, penceToPounds(et.class4NicPence)]);
  if (et.studentLoanPence > 0) rows.push(["", "Student loan repayment", penceToPounds(et.studentLoanPence)]);
  rows.push(["", "Total tax before credits", penceToPounds(et.totalTaxBeforeCreditsPence)]);
  rows.push(["", "", ""]);
  rows.push(["", "CREDITS & PAYMENTS", ""]);
  if (et.pensionReliefPence > 0) rows.push(["", "Pension relief", penceToPounds(-et.pensionReliefPence)]);
  if (et.giftAidExtendPence > 0) rows.push(["", "Gift Aid rate relief", penceToPounds(-et.giftAidExtendPence)]);
  if (et.taxAlreadyPaidPence > 0) rows.push(["", "Tax already paid", penceToPounds(-et.taxAlreadyPaidPence)]);
  rows.push(["", "Total credits", penceToPounds(-et.totalCreditsPence)]);
  rows.push(["", "", ""]);
  rows.push(["", "BALANCE DUE", penceToPounds(et.balanceDuePence)]);

  return rows.map((r) => r.map(escapeCsv).join(",")).join("\r\n") + "\r\n";
}

/**
 * List available tax years for the business (current + previous 5 years).
 */
export function listAvailableTaxYears(): Array<{ taxYear: number; label: string }> {
  const current = getTaxYearForDate(new Date());
  const years: Array<{ taxYear: number; label: string }> = [];
  for (let y = current; y > current - 5; y--) {
    years.push({ taxYear: y, label: `${y - 1}/${String(y).slice(2)}` });
  }
  return years;
}
