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

export interface EstimatedTax {
  tradingProfitPence: number;
  personalAllowancePence: number;
  taxableIncomePence: number;
  incomeTaxPence: number;
  class2NicPence: number;
  class4NicPence: number;
  totalNicPence: number;
  employmentIncomePence: number;
  savingsIncomePence: number;
  dividendsIncomePence: number;
  propertyIncomePence: number;
  statePensionPence: number;
  pensionReliefPence: number;
  blindPersonAllowancePence: number;
  marriageAllowancePence: number;
  studentLoanPence: number;
  giftAidExtendPence: number;
  taxAlreadyPaidPence: number;
  paymentsOnAccountPence: number;
  totalTaxBeforeCreditsPence: number;
  totalCreditsPence: number;
  balanceDuePence: number;
  taxBreakdown: {
    nonSavingsBasicPence: number;
    nonSavingsHigherPence: number;
    nonSavingsAdditionalPence: number;
    savingsBasicPence: number;
    savingsHigherPence: number;
    savingsAdditionalPence: number;
    dividendBasicPence: number;
    dividendHigherPence: number;
    dividendAdditionalPence: number;
  };
  rates: {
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
  };
}

export interface SelfAssessmentResult {
  taxYear: number;
  taxYearLabel: string;
  startDate: string;
  endDate: string;
  accountingMethod: string;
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

  sa103Boxes: Sa103Box[];
  estimatedTax: EstimatedTax;
  invoiceCount: number;
  expenseCount: number;
  mileageEntryCount: number;
}

export interface TaxAdjustments {
  employmentIncome: number;
  savingsIncome: number;
  dividendsIncome: number;
  propertyIncome: number;
  statePension: number;
  pensionContributions: number;
  marriageAllowance: number;
  blindPersonAllowance: boolean;
  studentLoan: number;
  studentLoanPlan: string;
  giftAid: number;
  childBenefitAmount: number;
  taxAlreadyPaid: number;
  paymentsOnAccount: number;
}

export const DEFAULT_ADJUSTMENTS: TaxAdjustments = {
  employmentIncome: 0,
  savingsIncome: 0,
  dividendsIncome: 0,
  propertyIncome: 0,
  statePension: 0,
  pensionContributions: 0,
  marriageAllowance: 0,
  blindPersonAllowance: false,
  studentLoan: 0,
  studentLoanPlan: "NONE",
  giftAid: 0,
  childBenefitAmount: 0,
  taxAlreadyPaid: 0,
  paymentsOnAccount: 0,
};
