import { describe, expect, it } from "vitest";
import { calculateEstimatedTax, exportSelfAssessmentCsv, getTaxRates, type SelfAssessmentResult } from "@/server/self-assessment";

// ---------------------------------------------------------------------------
// calculateEstimatedTax — hand-computed reference values
// ---------------------------------------------------------------------------

describe("calculateEstimatedTax", () => {
  it("returns zero for zero or negative profit", () => {
    const result = calculateEstimatedTax(0, 2026);
    expect(result.tradingProfitPence).toBe(0);
    expect(result.incomeTaxPence).toBe(0);
    expect(result.class4NicPence).toBe(0);
    expect(result.totalTaxBeforeCreditsPence).toBe(0);

    const negative = calculateEstimatedTax(-100_000, 2026);
    expect(negative.totalTaxBeforeCreditsPence).toBe(0);
  });

  it("calculates basic-rate tax correctly (£30,000 profit)", () => {
    // £30,000 = 3_000_000p
    // Personal allowance: £12,570 = 1_257_000p (full, income < £100k)
    // Taxable income: £30,000 - £12,570 = £17,430 = 1_743_000p
    // Income tax: £17,430 × 20% = £3,486 = 348_600p
    // Class 2 NIC: £0 (abolished from April 2024)
    // Class 4 NIC: (£30,000 - £12,570) × 6% = £17,430 × 6% = £1,045.80 = 104_580p
    // Student loan: auto-calculated only when a plan is selected
    const result = calculateEstimatedTax(3_000_000, 2026, { studentLoanPlan: "PLAN_2" });

    expect(result.personalAllowancePence).toBe(1_257_000);
    expect(result.taxableIncomePence).toBe(1_743_000);
    expect(result.incomeTaxPence).toBe(348_600);
    expect(result.class2NicPence).toBe(0);
    expect(result.class4NicPence).toBe(104_580);
    // Student loan Plan 2: (£30,000 - £28,470) × 9% = £1,530 × 9% = £137.70 = 13_770p
    expect(result.studentLoanPence).toBe(13_770);
    expect(result.totalTaxBeforeCreditsPence).toBe(348_600 + 0 + 104_580 + 13_770);
  });

  it("calculates higher-rate tax correctly (£70,000 profit)", () => {
    // £70,000 = 7_000_000p
    // Personal allowance: £12,570 = 1_257_000p (full)
    // Taxable income: £70,000 - £12,570 = £57,430 = 5_743_000p
    // Income tax:
    //   Basic band: (£50,270 - £12,570) = £37,700 × 20% = £7,540
    //   Higher band: (£57,430 - £37,700) = £19,730 × 40% = £7,892
    //   Total: £7,540 + £7,892 = £15,432 = 1_543_200p
    // Class 4 NIC:
    //   Standard: (£50,270 - £12,570) = £37,700 × 6% = £2,262
    //   Higher: (£70,000 - £50,270) = £19,730 × 2% = £394.60
    //   Total: £2,262 + £394.60 = £2,656.60 = 265_660p
    const result = calculateEstimatedTax(7_000_000, 2026);

    expect(result.personalAllowancePence).toBe(1_257_000);
    expect(result.taxableIncomePence).toBe(5_743_000);
    expect(result.incomeTaxPence).toBe(1_543_200);
    expect(result.class4NicPence).toBe(265_660);
  });

  it("tapers personal allowance above £100,000", () => {
    // £110,000 = 11_000_000p
    // Taper: (£110,000 - £100,000) / 2 = £5,000 = 500_000p
    // Personal allowance: £12,570 - £5,000 = £7,570 = 757_000p
    // Taxable income: £110,000 - £7,570 = £102,430 = 10_243_000p
    const result = calculateEstimatedTax(11_000_000, 2026);

    expect(result.personalAllowancePence).toBe(757_000);
    expect(result.taxableIncomePence).toBe(10_243_000);
    // Income tax: (£37,700 × 20%) + (£64,730 × 40%) = £7,540 + £25,892 = £33,432 = 3_343_200p
    expect(result.incomeTaxPence).toBe(3_343_200);
  });

  it("eliminates personal allowance above £125,140", () => {
    // £130,000 = 13_000_000p
    // Taper: (£130,000 - £100,000) / 2 = £15,000 = 1_500_000p
    // Personal allowance: max(0, £12,570 - £15,000) = £0
    const result = calculateEstimatedTax(13_000_000, 2026);

    expect(result.personalAllowancePence).toBe(0);
    expect(result.taxableIncomePence).toBe(13_000_000);
  });

  it("applies correct NIC for income just above lower threshold", () => {
    // £13,000 = 1_300_000p
    // Class 2: £0 (abolished from April 2024)
    // Class 4: (£13,000 - £12,570) × 6% = £430 × 6% = £25.80 = 2_580p
    const result = calculateEstimatedTax(1_300_000, 2026);
    expect(result.class2NicPence).toBe(0);
    expect(result.class4NicPence).toBe(2_580);
  });

  it("returns zero Class 2 NIC below threshold", () => {
    // £12,000 = 1_200_000p (below £12,570)
    const result = calculateEstimatedTax(1_200_000, 2026);
    expect(result.class2NicPence).toBe(0);
  });

  it("applies employment income on top of trading profit", () => {
    // £30,000 trading + £20,000 employment = £50,000 total non-savings
    // Personal allowance: £12,570 (full, total < £100k)
    // Taxable: £50,000 - £12,570 = £37,430
    // All within basic band (£37,700)
    // Income tax: £37,430 × 20% = £7,486
    const result = calculateEstimatedTax(3_000_000, 2026, { employmentIncomePence: 2_000_000 });

    expect(result.taxableIncomePence).toBe(3_743_000);
    expect(result.incomeTaxPence).toBe(748_600);
    // Class 4 NIC only on trading profit
    expect(result.class4NicPence).toBe(104_580);
  });

  it("applies pension relief", () => {
    // £30,000 profit, £10,000 pension contribution
    // Basic rate taxpayer — provider already claimed 20% at source
    // Additional SA relief: £0 (basic rate gets no extra)
    const result = calculateEstimatedTax(3_000_000, 2026, { pensionContributionsPence: 1_000_000 });

    expect(result.pensionReliefPence).toBe(0);
    expect(result.totalCreditsPence).toBe(0);
  });

  it("applies pension relief for higher-rate taxpayer", () => {
    // £70,000 profit — higher rate taxpayer
    // £10,000 net pension contribution → gross = £12,500
    // Additional SA relief: 20% of gross = £2,500
    const result = calculateEstimatedTax(7_000_000, 2026, { pensionContributionsPence: 1_000_000 });

    expect(result.pensionReliefPence).toBe(250_000);
    expect(result.totalCreditsPence).toBe(250_000);
  });

  it("applies Marriage Allowance", () => {
    // £14,000 trading profit (just above threshold, no Class 4 NIC)
    const result = calculateEstimatedTax(1_400_000, 2026, { marriageAllowancePence: 1260_00 });

    // Marriage Allowance of £1,260
    expect(result.marriageAllowancePence).toBe(1260_00);
    // Taxable: £14,000 - £12,570 - £1,260 = £170
    expect(result.taxableIncomePence).toBe(17_000);
    // Income tax: £170 × 20% = £34 = 3_400p
    expect(result.incomeTaxPence).toBe(3_400);
  });

  it("deducts tax already paid", () => {
    // £30,000 profit, £2,000 already paid via PAYE
    const result = calculateEstimatedTax(3_000_000, 2026, { taxAlreadyPaidPence: 200_000 });

    expect(result.taxAlreadyPaidPence).toBe(200_000);
    expect(result.balanceDuePence).toBe(result.totalTaxBeforeCreditsPence - 200_000);
  });

  it("applies Personal Savings Allowance for basic rate taxpayer", () => {
    // £30,000 trading profit, £2,000 savings interest
    // PSA: £1,000 (basic rate)
    // Taxable savings: £2,000 - £1,000 = £1,000
    // Savings tax: £1,000 × 20% = £200
    const result = calculateEstimatedTax(3_000_000, 2026, { savingsIncomePence: 200_000 });

    expect(result.savingsIncomePence).toBe(200_000);
    // Total income tax: £3,486 (trading) + £200 (savings) = £3,686
    expect(result.incomeTaxPence).toBe(368_600);
  });

  it("applies reduced Personal Savings Allowance for higher rate taxpayer", () => {
    // £70,000 trading profit, £2,000 savings interest
    // PSA: £500 (higher rate)
    // Taxable savings: £2,000 - £500 = £1,500
    // Savings fill remaining bands after non-savings income
    // Non-savings taxable: £57,430, used: basic £37,700 + higher £19,730 = all used
    // Savings all at higher rate: £1,500 × 40% = £600
    const result = calculateEstimatedTax(7_000_000, 2026, { savingsIncomePence: 200_000 });

    expect(result.savingsIncomePence).toBe(200_000);
    // Total income tax: £15,432 (trading) + £600 (savings) = £16,032
    expect(result.incomeTaxPence).toBe(1_603_200);
  });
});

// ---------------------------------------------------------------------------
// Tax rates
// ---------------------------------------------------------------------------

describe("getTaxRates", () => {
  it("returns 2025/26 rates for tax year 2026", () => {
    const rates = getTaxRates(2026);
    expect(rates.personalAllowance).toBe(1_257_000);
    expect(rates.basicRate).toBe(20);
    expect(rates.higherRate).toBe(40);
    expect(rates.basicThreshold).toBe(5_027_000);
    expect(rates.class4Rate).toBe(6);
    expect(rates.class4HigherRate).toBe(2);
    expect(rates.class2WeeklyPence).toBe(0);
    expect(rates.marriageAllowance).toBe(1260_00);
  });
});

// ---------------------------------------------------------------------------
// CSV export
// ---------------------------------------------------------------------------

describe("exportSelfAssessmentCsv", () => {
  const mockResult: SelfAssessmentResult = {
    taxYear: 2026,
    taxYearLabel: "2025/26",
    startDate: "2025-04-06T00:00:00.000Z",
    endDate: "2026-04-05T23:59:59.000Z",
    accountingMethod: "cash",
    turnoverPence: 500_000, // £5,000.00
    otherBusinessIncomePence: 0,
    expenseCategories: [
      { hmrcCategoryId: "1", hmrcCategoryName: "Office costs", hmrcCategoryCode: "office", amountPence: 25_000 },
      { hmrcCategoryId: "2", hmrcCategoryName: "Travel costs", hmrcCategoryCode: "travel", amountPence: 15_000 },
    ],
    totalExpensesPence: 40_000,
    mileage: {
      totalMiles: 5000,
      totalAmountPence: 225_000,
      byVehicleType: { car: { miles: 5000, amountPence: 225_000 } },
    },
    netProfitPence: 435_000,
    cis: { totalDeductionsPence: 0, count: 0 },
    isVatRegistered: false,
    vatAdjustmentPence: 0,
    vatAdjustmentKind: null,
    expenseVatReclaimedPence: 0,
    sa103Boxes: [
      { boxNumber: "9", description: "Turnover", amountPence: 500_000 },
      { boxNumber: "36", description: "Net profit or loss", amountPence: 435_000 },
    ],
    estimatedTax: {
      tradingProfitPence: 435_000,
      personalAllowancePence: 0, // PA fully tapered at >£125,140
      taxableIncomePence: 435_000,
      // Income tax: £37,700×20% + £74,870×40% + £322,430×45% = £160,571.50
      incomeTaxPence: 160_572,
      class2NicPence: 0,
      // Class 4 NIC: £37,700×6% + £384,730×2% = £10,026.60
      class4NicPence: 10_027,
      totalNicPence: 10_027,
      employmentIncomePence: 0,
      savingsIncomePence: 0,
      dividendsIncomePence: 0,
      propertyIncomePence: 0,
      statePensionPence: 0,
      pensionReliefPence: 0,
      blindPersonAllowancePence: 0,
      marriageAllowancePence: 0,
      studentLoanPence: 0,
      giftAidExtendPence: 0,
      taxAlreadyPaidPence: 0,
      paymentsOnAccountPence: 0,
      totalTaxBeforeCreditsPence: 160_572 + 10_027,
      totalCreditsPence: 0,
      balanceDuePence: 160_572 + 10_027,
      taxBreakdown: { nonSavingsBasicPence: 0, nonSavingsHigherPence: 0, nonSavingsAdditionalPence: 0, savingsBasicPence: 0, savingsHigherPence: 0, savingsAdditionalPence: 0, dividendBasicPence: 0, dividendHigherPence: 0, dividendAdditionalPence: 0 },
      rates: { personalAllowance: 1_257_000, basicRate: 20, higherRate: 40, additionalRate: 45, dividendBasicRate: 8.75, dividendHigherRate: 33.75, dividendAdditionalRate: 39.35, dividendAllowance: 500_00, savingsStartRate: 0, savingsBasicRate: 20, savingsAllowanceBasic: 1000_00, savingsAllowanceHigher: 500_00, savingsAllowanceAdditional: 0, basicThreshold: 5_027_000, higherThreshold: 12_514_000, additionalThreshold: 12_514_000, paTaperThreshold: 10_000_000, class2WeeklyPence: 0, class2ThresholdPence: 1_257_000, class4Lower: 1_257_000, class4Upper: 5_027_000, class4Rate: 6, class4HigherRate: 2, marriageAllowance: 1260_00, blindPersonAllowance: 2520_00, pensionReliefRate: 20, giftAidExtendRate: 25, studentLoanPlan1: { rate: 9, threshold: 26_065_00 }, studentLoanPlan2: { rate: 9, threshold: 28_470_00 }, studentLoanPlan4: { rate: 9, threshold: 32_745_00 }, studentLoanPostgrad: { rate: 6, threshold: 21_000_00 } },
    },
    invoiceCount: 15,
    expenseCount: 8,
    mileageEntryCount: 42,
  };

  it("generates valid CSV with header row", () => {
    const csv = exportSelfAssessmentCsv(mockResult);
    const lines = csv.split("\r\n");
    expect(lines[0]).toBe("SA103 Box,Description,Amount (£)");
  });

  it("includes tax year label", () => {
    const csv = exportSelfAssessmentCsv(mockResult);
    expect(csv).toContain("2025/26");
  });

  it("includes SA103 box values", () => {
    const csv = exportSelfAssessmentCsv(mockResult);
    expect(csv).toContain("9,Turnover,5000.00");
    expect(csv).toContain("36,Net profit or loss,4350.00");
  });

  it("includes expense breakdown", () => {
    const csv = exportSelfAssessmentCsv(mockResult);
    expect(csv).toContain("EXPENSE BREAKDOWN BY HMRC CATEGORY");
    expect(csv).toContain("Office costs,250.00");
    expect(csv).toContain("Travel costs,150.00");
  });

  it("includes mileage breakdown", () => {
    const csv = exportSelfAssessmentCsv(mockResult);
    expect(csv).toContain("MILEAGE BREAKDOWN");
    expect(csv).toContain("Total miles: 5000.0");
  });

  it("includes full tax estimate with Class 2 NIC", () => {
    const csv = exportSelfAssessmentCsv(mockResult);
    expect(csv).toContain("TAX ESTIMATE");
    expect(csv).toContain("Trading profit,4350.00");
    expect(csv).toContain("Class 2 NIC");
    expect(csv).toContain("Class 4 NIC");
    expect(csv).toContain("BALANCE DUE");
  });

  it("includes CIS section when deductions present", () => {
    const withCis = { ...mockResult, cis: { totalDeductionsPence: 50_000, count: 3 } };
    const csv = exportSelfAssessmentCsv(withCis);
    expect(csv).toContain("CIS DEDUCTIONS");
    expect(csv).toContain("3 deduction(s),500.00");
  });

  it("omits CIS section when no deductions", () => {
    const csv = exportSelfAssessmentCsv(mockResult);
    expect(csv).not.toContain("CIS DEDUCTIONS");
  });

  it("includes other income when present", () => {
    const withOther = {
      ...mockResult,
      estimatedTax: {
        ...mockResult.estimatedTax,
        employmentIncomePence: 200_000,
      },
    };
    const csv = exportSelfAssessmentCsv(withOther);
    expect(csv).toContain("Employment income,2000.00");
  });

  it("handles empty data gracefully", () => {
    const empty: SelfAssessmentResult = {
      ...mockResult,
      turnoverPence: 0,
      totalExpensesPence: 0,
      netProfitPence: 0,
      mileage: { totalMiles: 0, totalAmountPence: 0, byVehicleType: {} },
      expenseCategories: [],
      sa103Boxes: [
        { boxNumber: "9", description: "Turnover", amountPence: 0 },
        { boxNumber: "36", description: "Net profit or loss", amountPence: 0 },
      ],
      estimatedTax: {
        ...mockResult.estimatedTax,
        tradingProfitPence: 0,
        personalAllowancePence: 0,
        taxableIncomePence: 0,
        incomeTaxPence: 0,
        class2NicPence: 0,
        class4NicPence: 0,
        totalNicPence: 0,
        totalTaxBeforeCreditsPence: 0,
        totalCreditsPence: 0,
        balanceDuePence: 0,
      },
    };
    const csv = exportSelfAssessmentCsv(empty);
    expect(csv).toContain("SA103 Box");
    expect(csv).toContain("0.00");
  });
});
