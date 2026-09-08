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
import { requireBusinessId } from "@/server/business-id";
import { getTaxYearRange, getTaxYearForDate } from "@/server/mileage";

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
  /** Personal pension contributions (pence) — gets 20% relief at source. */
  pensionContributionsPence: number;
  /** Marriage Allowance claimed (£126 = 12600p). */
  marriageAllowancePence: number;
  /** Student loan repayment (pence). */
  studentLoanPence: number;
  /** Gift Aid donations (pence) — extends basic rate band by 25%. */
  giftAidPence: number;
  /** Tax already paid: PAYE, payments on account, CIS at source (pence). */
  taxAlreadyPaidPence: number;
}

export const DEFAULT_ADJUSTMENTS: TaxAdjustments = {
  employmentIncomePence: 0,
  savingsIncomePence: 0,
  dividendsIncomePence: 0,
  propertyIncomePence: 0,
  pensionContributionsPence: 0,
  marriageAllowancePence: 0,
  studentLoanPence: 0,
  giftAidPence: 0,
  taxAlreadyPaidPence: 0,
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

  // Adjustments
  pensionReliefPence: number;
  marriageAllowancePence: number;
  studentLoanPence: number;
  giftAidExtendPence: number;
  taxAlreadyPaidPence: number;

  // Final
  totalTaxBeforeCreditsPence: number;
  totalCreditsPence: number;
  balanceDuePence: number;

  rates: {
    personalAllowance: number;
    basicRate: number;
    higherRate: number;
    additionalRate: number;
    dividendBasicRate: number;
    dividendHigherRate: number;
    savingsStartRate: number;
    savingsBasicRate: number;
    basicThreshold: number;
    higherThreshold: number;
    additionalThreshold: number;
    class2WeeklyPence: number;
    class2ThresholdPence: number;
    class4Lower: number;
    class4Upper: number;
    class4Rate: number;
    class4HigherRate: number;
    marriageAllowance: number;
    pensionReliefRate: number;
    giftAidExtendRate: number;
    studentLoanRate: number;
  };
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
// HMRC tax rates (2025/26 — update annually)
// ---------------------------------------------------------------------------

const TAX_RATES_2025_26 = {
  personalAllowance: 12_570 * 100, // £12,570 in pence
  basicRate: 20,
  higherRate: 40,
  additionalRate: 45,
  dividendBasicRate: 8.75,
  dividendHigherRate: 33.75,
  savingsStartRate: 0,
  savingsBasicRate: 20,
  basicThreshold: 50_270 * 100, // £50,270 in pence
  higherThreshold: 125_140 * 100, // £125,140 in pence
  additionalThreshold: 125_140 * 100,
  class2WeeklyPence: 0, // Class 2 NIC abolished from April 2024
  class2ThresholdPence: 12_570 * 100, // Small Profits Threshold (for reference only)
  class4Lower: 12_570 * 100, // £12,570 in pence
  class4Upper: 50_270 * 100, // £50,270 in pence
  class4Rate: 6,
  class4HigherRate: 2,
  marriageAllowance: 1260_00, // £1,260 in pence
  pensionReliefRate: 20, // basic rate relief at source
  giftAidExtendRate: 25, // basic rate band extended by 25%
  studentLoanRate: 9, // Plan 2 rate (most common)
};

// ---------------------------------------------------------------------------
// Pure computation helpers (testable without DB)
// ---------------------------------------------------------------------------

/** Get the applicable tax rates for a given tax year. Currently returns 2025/26 rates. */
export function getTaxRates(_taxYear: number) {
  // TODO: add 2026/27+ rates when HMRC publishes them
  return TAX_RATES_2025_26;
}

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
      pensionReliefPence: 0,
      marriageAllowancePence: 0,
      studentLoanPence: adj.studentLoanPence,
      giftAidExtendPence: 0,
      taxAlreadyPaidPence: adj.taxAlreadyPaidPence,
      totalTaxBeforeCreditsPence: 0,
      totalCreditsPence: 0,
      balanceDuePence: -adj.taxAlreadyPaidPence,
      rates,
    };
  }

  // --- Total non-savings/non-dividend income ---
  const totalNonSavingsIncome = tradingProfitPence + adj.employmentIncomePence + adj.propertyIncomePence;

  // --- Gift Aid: extends basic rate band by the full gross donation amount ---
  const giftAidGrossPence = Math.round((adj.giftAidPence * 100) / 80); // net × 100/80 = gross
  const giftAidExtendPence = giftAidGrossPence; // band extended by 100% of gross

  // --- Extended basic rate band (includes Gift Aid extension) ---
  const extendedBasicBand = (rates.basicThreshold - rates.personalAllowance) + giftAidExtendPence;

  // --- Personal allowance tapers by £1 for every £2 of income above £100,000 ---
  // Taper is based on total adjusted net income (excluding savings/dividends for the threshold)
  let personalAllowance = rates.personalAllowance;
  if (totalNonSavingsIncome > 100_000 * 100) {
    const taperAmount = Math.floor((totalNonSavingsIncome - 100_000 * 100) / 2);
    personalAllowance = Math.max(0, personalAllowance - taperAmount);
  }

  // --- Marriage Allowance ---
  const marriageAllowance = adj.marriageAllowancePence > 0 ? rates.marriageAllowance : 0;

  // --- Effective non-savings income after personal allowance + marriage allowance ---
  const effectiveNonSavings = Math.max(0, totalNonSavingsIncome - personalAllowance - marriageAllowance);

  // --- Income tax on non-savings income ---
  let incomeTaxNonSavings = 0;
  if (effectiveNonSavings > 0) {
    const basicAmount = Math.min(effectiveNonSavings, extendedBasicBand);
    const higherAmount = Math.min(
      Math.max(0, effectiveNonSavings - extendedBasicBand),
      rates.higherThreshold - rates.basicThreshold,
    );
    const additionalAmount = Math.max(0, effectiveNonSavings - extendedBasicBand - (rates.higherThreshold - rates.basicThreshold));
    incomeTaxNonSavings = Math.round(
      (basicAmount * rates.basicRate) / 100 +
      (higherAmount * rates.higherRate) / 100 +
      (additionalAmount * rates.additionalRate) / 100,
    );
  }

  // --- Tax on savings income ---
  // Savings allowance: £1,000 for basic rate, £500 for higher rate, £0 for additional rate
  // (included within the bands above — savings sit on top of non-savings)
  let incomeTaxSavings = 0;
  if (adj.savingsIncomePence > 0) {
    let savingsAllowance: number;
    if (totalNonSavingsIncome <= rates.basicThreshold) {
      savingsAllowance = 1_000 * 100; // £1,000 for basic rate taxpayers
    } else if (totalNonSavingsIncome <= rates.higherThreshold) {
      savingsAllowance = 500 * 100; // £500 for higher rate taxpayers
    } else {
      savingsAllowance = 0; // no allowance for additional rate
    }
    const taxableSavings = Math.max(0, adj.savingsIncomePence - savingsAllowance);
    if (taxableSavings > 0) {
      // Savings fill the remaining bands after non-savings income
      const nonSavingsUsedBands = effectiveNonSavings;
      const remainingBasic = Math.max(0, extendedBasicBand - nonSavingsUsedBands);
      const remainingHigher = Math.max(0, (rates.higherThreshold - rates.basicThreshold) - Math.max(0, nonSavingsUsedBands - extendedBasicBand));

      const savingsBasicAmount = Math.min(taxableSavings, remainingBasic);
      const savingsHigherAmount = Math.min(Math.max(0, taxableSavings - savingsBasicAmount), remainingHigher);
      const savingsAdditionalAmount = Math.max(0, taxableSavings - savingsBasicAmount - savingsHigherAmount);

      incomeTaxSavings = Math.round(
        (savingsBasicAmount * rates.basicRate) / 100 +
        (savingsHigherAmount * rates.higherRate) / 100 +
        (savingsAdditionalAmount * rates.additionalRate) / 100,
      );
    }
  }

  // --- Tax on dividend income ---
  // £500 dividend allowance (2025/26), then 8.75% / 33.75% / 39.35%
  let incomeTaxDividends = 0;
  if (adj.dividendsIncomePence > 0) {
    const dividendAllowance = 500 * 100; // £500
    const taxableDividends = Math.max(0, adj.dividendsIncomePence - dividendAllowance);
    if (taxableDividends > 0) {
      // Dividends fill the remaining bands after non-savings + savings
      const totalNonSavingsPlusSavings = effectiveNonSavings + adj.savingsIncomePence;
      const remainingBasicForDiv = Math.max(0, extendedBasicBand - totalNonSavingsPlusSavings);
      const remainingHigherForDiv = Math.max(0, (rates.higherThreshold - rates.basicThreshold) - Math.max(0, totalNonSavingsPlusSavings - extendedBasicBand));

      const divBasicAmount = Math.min(taxableDividends, remainingBasicForDiv);
      const divHigherAmount = Math.min(Math.max(0, taxableDividends - divBasicAmount), remainingHigherForDiv);
      const divAdditionalAmount = Math.max(0, taxableDividends - divBasicAmount - divHigherAmount);

      incomeTaxDividends = Math.round(
        (divBasicAmount * rates.dividendBasicRate) / 100 +
        (divHigherAmount * rates.dividendHigherRate) / 100 +
        (divAdditionalAmount * 39.35) / 100,
      );
    }
  }

  const incomeTaxPence = incomeTaxNonSavings + incomeTaxSavings + incomeTaxDividends;

  // --- Pension relief: additional relief for higher/additional rate taxpayers ---
  // Basic rate: 20% relief claimed at source by pension provider (no SA claim)
  // Higher rate: additional 20% of gross contribution via SA
  // Additional rate: additional 25% of gross contribution via SA
  let pensionReliefPence = 0;
  if (adj.pensionContributionsPence > 0) {
    const pensionGrossPence = Math.round((adj.pensionContributionsPence * 100) / 80);
    // Determine marginal rate using the effectiveNonSavings (after PA + marriage allowance)
    if (effectiveNonSavings > extendedBasicBand) {
      // Higher or additional rate taxpayer — claim additional relief
      if (effectiveNonSavings > rates.higherThreshold) {
        // Additional rate: 45% - 20% = 25% of gross
        pensionReliefPence = Math.round((pensionGrossPence * 25) / 100);
      } else {
        // Higher rate: 40% - 20% = 20% of gross
        pensionReliefPence = Math.round((pensionGrossPence * 20) / 100);
      }
    }
    // Basic rate: provider already claimed 20% at source, nothing to claim on SA
  }

  // --- Class 2 NIC: abolished from April 2024 ---
  const class2Nic = tradingProfitPence >= rates.class2ThresholdPence
    ? rates.class2WeeklyPence * 52 // £3.45/week × 52 weeks = £179.40/year
    : 0;

  // --- Class 4 NIC: 6% between lower and upper threshold, 2% above ---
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

  // --- Student loan (Plan 2: 9% of income above £27,295 threshold) ---
  const studentLoanThreshold = 27_295 * 100; // Plan 2 threshold
  let studentLoan = adj.studentLoanPence;
  if (studentLoan === 0 && totalNonSavingsIncome > studentLoanThreshold) {
    studentLoan = Math.round(((totalNonSavingsIncome - studentLoanThreshold) * rates.studentLoanRate) / 100);
  }

  // --- Total tax before credits ---
  const totalTaxBeforeCredits = incomeTaxPence + totalNicPence + studentLoan;

  // --- Credits: pension relief + tax already paid ---
  const totalCredits = pensionReliefPence + adj.taxAlreadyPaidPence;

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
    pensionReliefPence,
    marriageAllowancePence: marriageAllowance,
    studentLoanPence: studentLoan,
    giftAidExtendPence: giftAidExtendPence,
    taxAlreadyPaidPence: adj.taxAlreadyPaidPence,
    totalTaxBeforeCreditsPence: totalTaxBeforeCredits,
    totalCreditsPence: totalCredits,
    balanceDuePence: balanceDue,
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
  ownerId: string,
  taxYear: number,
  accountingMethod: string,
  adjustments?: Partial<TaxAdjustments>,
): Promise<SelfAssessmentResult> {
  const businessId = await requireBusinessId(ownerId);

  const { start, end } = getTaxYearRange(taxYear);
  const taxYearLabel = `${taxYear - 1}/${String(taxYear).slice(2)}`;

  // Use the same date field as the quarterly engine
  const dateField = accountingMethod === "cash" ? "paidAt" : "issuedAt";

  // 1. Query paid invoices (income)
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
      sourceQuotationId: true,
    },
  });

  // 2. Query credit notes (reduce income)
  const creditNotes = await db.invoice.findMany({
    where: {
      businessId,
      type: "CREDIT_NOTE",
      status: { notIn: ["VOID"] },
      [dateField]: { gte: start, lte: end },
    },
    select: {
      id: true,
      grandTotalPence: true,
    },
  });

  const turnoverPence =
    invoices.reduce((sum, inv) => sum + Number(inv.grandTotalPence ?? 0), 0) -
    creditNotes.reduce((sum, cn) => sum + Number(cn.grandTotalPence ?? 0), 0);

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
      hmrcCategoryId: true,
      hmrcCategory: { select: { id: true, name: true, code: true } },
    },
  });

  // Aggregate expenses by HMRC category
  const expByCategory = new Map<string, { name: string; code: string; amount: number }>();
  for (const exp of allExpenses) {
    const existing = expByCategory.get(exp.hmrcCategoryId);
    const amt = Number(exp.amountPence);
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

  const totalExpensesPence = expenseCategories.reduce((s, c) => s + c.amountPence, 0);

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

  // 6. Compute net profit
  const netProfitPence = turnoverPence - totalExpensesPence - mileage.totalAmountPence;

  // 7. Build SA103 box values
  const sa103Boxes: Sa103Box[] = [];

  // Box 9: Turnover
  sa103Boxes.push({ boxNumber: "9", description: "Turnover", amountPence: turnoverPence });

  // Box 10.1: Other business income (always 0 in our system)
  sa103Boxes.push({ boxNumber: "10.1", description: "Other business income", amountPence: 0 });

  // Expense boxes (11-26)
  for (const def of SA103_BOX_DEFINITIONS) {
    if (def.boxNumber.startsWith("1") || def.boxNumber.startsWith("2")) {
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

  // Box 31: Mileage (simplified expenses / AMAP)
  sa103Boxes.push({ boxNumber: "31", description: "Mileage (simplified expenses / AMAP)", amountPence: mileage.totalAmountPence });

  // Box 32: Total allowable expenses
  sa103Boxes.push({ boxNumber: "32", description: "Total allowable expenses", amountPence: totalExpensesPence + mileage.totalAmountPence });

  // Box 35: CIS deductions
  sa103Boxes.push({ boxNumber: "35", description: "CIS deductions", amountPence: cis.totalDeductionsPence });

  // Box 36: Net profit or loss
  sa103Boxes.push({ boxNumber: "36", description: "Net profit or loss", amountPence: netProfitPence });

  // 8. Estimated tax (based on net profit, with user-provided adjustments)
  const estimatedTax = calculateEstimatedTax(netProfitPence, taxYear, adjustments);

  return {
    taxYear,
    taxYearLabel,
    startDate: start.toISOString(),
    endDate: end.toISOString(),
    accountingMethod,
    turnoverPence,
    otherBusinessIncomePence: 0,
    expenseCategories,
    totalExpensesPence,
    mileage,
    netProfitPence,
    cis,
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

/** Format pence as pounds with 2 decimal places. */
function penceToPounds(pence: number): string {
  return (pence / 100).toFixed(2);
}

/** Escape a CSV field if needed. */
function escapeCsv(field: string): string {
  if (/[,"\n\r]/.test(field)) {
    return `"${field.replace(/"/g, '""')}"`;
  }
  return field;
}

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
