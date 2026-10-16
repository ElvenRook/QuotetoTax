import { describe, it, expect } from "vitest";
import {
  buildEmploymentCsv,
  buildSavingsCsv,
  buildDividendsCsv,
  buildCapitalGainsCsv,
  buildCapitalAllowancesCsv,
  buildSummaryCsv,
  buildPropertyIrisCsv,
  buildPropertyGenericCsv,
  buildSelfEmploymentIrisCsv,
  buildSelfEmploymentGenericCsv,
  buildSelfEmploymentSageCsv,
} from "@/server/tax-pack";
import type { SelfAssessmentResult } from "@/server/self-assessment";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function parseCsvRows(csv: string): string[][] {
  return csv
    .trim()
    .split("\r\n")
    .map((line) => line.split(",").map((c) => c.trim()));
}

function mockSa(overrides: Partial<SelfAssessmentResult> = {}): SelfAssessmentResult {
  return {
    taxYear: 2026,
    taxYearLabel: "2025/26",
    startDate: "2025-04-06T00:00:00.000Z",
    endDate: "2026-04-05T23:59:59.999Z",
    accountingMethod: "cash",
    turnoverPence: 5000000,
    otherBusinessIncomePence: 0,
    expenseCategories: [
      { hmrcCategoryId: "1", hmrcCategoryCode: "office", hmrcCategoryName: "Office", amountPence: 150000 },
      { hmrcCategoryId: "2", hmrcCategoryCode: "travel", hmrcCategoryName: "Travel", amountPence: 80000 },
    ],
    totalExpensesPence: 230000,
    mileage: {
      totalMiles: 200,
      totalAmountPence: 12000,
      byVehicleType: {
        CAR: { miles: 150, amountPence: 9000 },
        MOTORCYCLE: { miles: 50, amountPence: 3000 },
      },
    },
    netProfitPence: 4782000,
    cis: { count: 2, totalDeductionsPence: 34000 },
    isVatRegistered: false,
    vatAdjustmentPence: 0,
    vatAdjustmentKind: null,
    expenseVatReclaimedPence: 0,
    sa103Boxes: [
      { boxNumber: "91", description: "Turnover", amountPence: 5000000 },
      { boxNumber: "97", description: "Total expenses", amountPence: 230000 },
      { boxNumber: "98", description: "Net profit", amountPence: 4782000 },
    ],
    estimatedTax: {
      tradingProfitPence: 4782000,
      employmentIncomePence: 0,
      savingsIncomePence: 0,
      dividendsIncomePence: 0,
      propertyIncomePence: 0,
      statePensionPence: 0,
      personalAllowancePence: 1257000,
      blindPersonAllowancePence: 0,
      marriageAllowancePence: 0,
      taxableIncomePence: 3525000,
      incomeTaxPence: 705000,
      class2NicPence: 0,
      class4NicPence: 104580,
      totalNicPence: 104580,
      studentLoanPence: 0,
      totalTaxBeforeCreditsPence: 809580,
      pensionReliefPence: 0,
      giftAidExtendPence: 0,
      taxAlreadyPaidPence: 0,
      paymentsOnAccountPence: 0,
      totalCreditsPence: 0,
      balanceDuePence: 809580,
      taxBreakdown: { nonSavingsBasicPence: 0, nonSavingsHigherPence: 0, nonSavingsAdditionalPence: 0, savingsBasicPence: 0, savingsHigherPence: 0, savingsAdditionalPence: 0, dividendBasicPence: 0, dividendHigherPence: 0, dividendAdditionalPence: 0 },
      rates: {
        personalAllowance: 125700,
        basicRate: 20,
        higherRate: 40,
        additionalRate: 45,
        dividendBasicRate: 8.75,
        dividendHigherRate: 33.75,
        savingsStartRate: 0,
        savingsBasicRate: 20,
        dividendAdditionalRate: 39.35,
        dividendAllowance: 500_00,
        savingsAllowanceBasic: 1000_00,
        savingsAllowanceHigher: 500_00,
        savingsAllowanceAdditional: 0,
        basicThreshold: 37700,
        higherThreshold: 125140,
        additionalThreshold: 125140,
        paTaperThreshold: 100000,
        class2WeeklyPence: 0,
        class2ThresholdPence: 0,
        class4Lower: 12570,
        class4Upper: 50270,
        class4Rate: 6,
        class4HigherRate: 2,
        marriageAllowance: 1260,
        blindPersonAllowance: 2520_00,
        pensionReliefRate: 20,
        giftAidExtendRate: 25,
        studentLoanPlan1: { rate: 9, threshold: 26_065_00 },
        studentLoanPlan2: { rate: 9, threshold: 28_470_00 },
        studentLoanPlan4: { rate: 9, threshold: 32_745_00 },
        studentLoanPostgrad: { rate: 6, threshold: 21_000_00 },
      },
    },
    invoiceCount: 10,
    expenseCount: 15,
    mileageEntryCount: 8,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Employment CSV
// ---------------------------------------------------------------------------

describe("buildEmploymentCsv", () => {
  it("produces correct header and data rows", () => {
    const csv = buildEmploymentCsv([
      {
        employerName: "Acme Ltd",
        payeReference: "AB/12345",
        taxCode: "1257L",
        grossPayPence: 4500000,
        taxDeductedPence: 800000,
        nicDeductedPence: 300000,
        benefitsInKindPence: 20000,
        expensesBenefitPence: 5000,
        statutoryPaymentsPence: 0,
      },
    ]);

    const rows = parseCsvRows(csv);
    expect(rows[0]).toEqual([
      "Employer Name", "PAYE Reference", "Tax Code", "Gross Pay (£)", "Tax Deducted (£)", "NIC Deducted (£)", "Benefits in Kind (£)", "Expenses Benefit (£)", "Statutory Payments (£)",
    ]);
    expect(rows[1]).toEqual([
      "Acme Ltd", "AB/12345", "1257L", "45000.00", "8000.00", "3000.00", "200.00", "50.00", "0.00",
    ]);
  });

  it("returns only header when empty array", () => {
    const csv = buildEmploymentCsv([]);
    const rows = parseCsvRows(csv);
    expect(rows).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Savings CSV
// ---------------------------------------------------------------------------

describe("buildSavingsCsv", () => {
  it("maps account types to human-readable labels", () => {
    const csv = buildSavingsCsv([
      { sourceName: "Barclays", accountType: "TAXED_UK", grossAmountPence: 120000, taxDeductedPence: 24000 },
      { sourceName: "HSBC Offshore", accountType: "UNTAXED_FOREIGN", grossAmountPence: 50000, taxDeductedPence: 0 },
    ]);

    const rows = parseCsvRows(csv);
    expect(rows[0]).toEqual(["Source", "Account Type", "Gross Amount (£)", "Tax Deducted (£)"]);
    expect(rows[1]).toEqual(["Barclays", "Taxed UK interest", "1200.00", "240.00"]);
    expect(rows[2]).toEqual(["HSBC Offshore", "Untaxed foreign interest", "500.00", "0.00"]);
  });
});

// ---------------------------------------------------------------------------
// Dividends CSV
// ---------------------------------------------------------------------------

describe("buildDividendsCsv", () => {
  it("includes share class and tax credit", () => {
    const csv = buildDividendsCsv([
      { companyName: "Foo PLC", shareClass: "Ordinary", amountPence: 800000, taxCreditPence: 7500 },
      { companyName: "Bar PLC", shareClass: null, amountPence: 150000, taxCreditPence: 1406 },
    ]);

    const rows = parseCsvRows(csv);
    expect(rows[0]).toEqual(["Company", "Share Class", "Dividend Amount (£)", "Tax Credit (£)"]);
    expect(rows[1]).toEqual(["Foo PLC", "Ordinary", "8000.00", "75.00"]);
    expect(rows[2]).toEqual(["Bar PLC", "", "1500.00", "14.06"]);
  });
});

// ---------------------------------------------------------------------------
// Capital Gains CSV
// ---------------------------------------------------------------------------

describe("buildCapitalGainsCsv", () => {
  it("computes gain/loss per disposal row", () => {
    const csv = buildCapitalGainsCsv([
      {
        assetDescription: "20 Lotus Elise",
        category: "other",
        acquisitionDate: new Date("2020-03-15"),
        acquisitionCostPence: 2000000,
        disposalDate: new Date("2025-08-20"),
        disposalProceedsPence: 2500000,
        allowableCostsPence: 100000,
      },
    ]);

    const rows = parseCsvRows(csv);
    expect(rows[0]).toEqual([
      "Asset Description", "Category", "Acquisition Date", "Acquisition Cost (£)", "Disposal Date", "Disposal Proceeds (£)", "Allowable Costs (£)", "Gain/Loss (£)",
    ]);
    // Gain = 2500000 - 2000000 - 100000 = 400000 pence = £4000.00
    expect(rows[1][7]).toBe("4000.00");
    expect(rows[1][2]).toBe("15/03/2020");
    expect(rows[1][4]).toBe("20/08/2025");
  });
});

// ---------------------------------------------------------------------------
// Capital Allowances CSV
// ---------------------------------------------------------------------------

describe("buildCapitalAllowancesCsv", () => {
  it("maps allowance type codes to descriptive labels", () => {
    const csv = buildCapitalAllowancesCsv([
      { assetName: "Laptop", allowanceType: "AIA", originalCostPence: 150000, poolValuePence: 0, claimAmountPence: 150000 },
      { assetName: "Van", allowanceType: "WDA_18", originalCostPence: 3000000, poolValuePence: 2850000, claimAmountPence: 150000 },
    ]);

    const rows = parseCsvRows(csv);
    expect(rows[0]).toEqual(["Asset", "Allowance Type", "Original Cost (£)", "Pool Value (£)", "Allowance Claimed (£)"]);
    expect(rows[1][1]).toBe("Annual Investment Allowance (100%)");
    expect(rows[1][4]).toBe("1500.00");
    expect(rows[2][1]).toBe("Writing Down Allowance (18%)");
  });
});

// ---------------------------------------------------------------------------
// Summary CSV
// ---------------------------------------------------------------------------

describe("buildSummaryCsv", () => {
  const personal = {
    utrNumber: "1234567890",
    nin: "AB123456C",
    dateOfBirth: "15/06/1980",
    businessDescription: "Plumbing services",
  };

  it("includes personal details section", () => {
    const csv = buildSummaryCsv(mockSa(), personal);
    expect(csv).toContain("UTR");
    expect(csv).toContain("1234567890");
    expect(csv).toContain("National Insurance Number");
    expect(csv).toContain("AB123456C");
    expect(csv).toContain("Plumbing services");
  });

  it("includes tax rates used section", () => {
    const csv = buildSummaryCsv(mockSa(), personal);
    expect(csv).toContain("TAX RATES USED");
    expect(csv).toContain("20%");
    expect(csv).toContain("40%");
    expect(csv).toContain("Class 4 NIC: 6% / 2% higher");
  });

  it("formats amounts as pounds with 2 dp", () => {
    const csv = buildSummaryCsv(mockSa(), personal);
    expect(csv).toContain("50000.00");
    expect(csv).toContain("2300.00");
  });

  it("omits personal details when null", () => {
    const noPersonal = { utrNumber: null, nin: null, dateOfBirth: null, businessDescription: null };
    const csv = buildSummaryCsv(mockSa(), noPersonal);
    // Should not have UTR row when null
    expect(csv).not.toContain("UTR,1234567890");
  });

  it("shows balance due", () => {
    const csv = buildSummaryCsv(mockSa(), personal);
    expect(csv).toContain("BALANCE DUE");
    expect(csv).toContain("8095.80");
  });
});

// ---------------------------------------------------------------------------
// Property CSVs
// ---------------------------------------------------------------------------

describe("buildPropertyIrisCsv", () => {
  it("produces IRIS-compatible property entries", () => {
    const csv = buildPropertyIrisCsv([
      {
        propertyAddress: "12 High St",
        rentReceivedPence: 1200000,
        repairsPence: 50000,
        agentFeesPence: 120000,
        insurancePence: 30000,
        legalFeesPence: 0,
        groundRentPence: 20000,
        mortgageInterestPence: 400000,
        otherExpensesPence: 10000,
      },
    ]);

    const rows = parseCsvRows(csv);
    expect(rows[0]).toEqual(["Entry", "Description", "IRIS Category", "Amount", "Date"]);
    // Rent received
    expect(rows[1][1]).toContain("Rent received");
    expect(rows[1][2]).toBe("Rent");
    expect(rows[1][3]).toBe("12000.00");
    // Repairs negative
    expect(rows[2][1]).toContain("Repairs");
    expect(rows[2][3]).toBe("-500.00");
  });
});

describe("buildPropertyGenericCsv", () => {
  it("produces generic property entries with address column", () => {
    const csv = buildPropertyGenericCsv([
      {
        propertyAddress: "12 High St",
        rentReceivedPence: 1200000,
        repairsPence: 0,
        agentFeesPence: 0,
        insurancePence: 0,
        legalFeesPence: 0,
        groundRentPence: 0,
        mortgageInterestPence: 0,
        otherExpensesPence: 0,
      },
    ]);

    const rows = parseCsvRows(csv);
    expect(rows[0]).toEqual(["Date", "Description", "Property", "Category", "Amount"]);
    expect(rows[1][2]).toBe("12 High St");
    expect(rows[1][3]).toBe("Income");
  });
});

// ---------------------------------------------------------------------------
// Edge cases: Empty arrays
// ---------------------------------------------------------------------------

describe("Empty array edge cases", () => {
  it("buildSavingsCsv returns header only for empty array", () => {
    const csv = buildSavingsCsv([]);
    expect(parseCsvRows(csv)).toHaveLength(1);
  });

  it("buildDividendsCsv returns header only for empty array", () => {
    const csv = buildDividendsCsv([]);
    expect(parseCsvRows(csv)).toHaveLength(1);
  });

  it("buildCapitalGainsCsv returns header only for empty array", () => {
    const csv = buildCapitalGainsCsv([]);
    expect(parseCsvRows(csv)).toHaveLength(1);
  });

  it("buildCapitalAllowancesCsv returns header only for empty array", () => {
    const csv = buildCapitalAllowancesCsv([]);
    expect(parseCsvRows(csv)).toHaveLength(1);
  });

  it("buildPropertyIrisCsv returns header only for empty array", () => {
    const csv = buildPropertyIrisCsv([]);
    expect(parseCsvRows(csv)).toHaveLength(1);
  });

  it("buildPropertyGenericCsv returns header only for empty array", () => {
    const csv = buildPropertyGenericCsv([]);
    expect(parseCsvRows(csv)).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Edge cases: CSV escaping
// ---------------------------------------------------------------------------

describe("CSV escaping", () => {
  it("escapes employer names containing commas", () => {
    const csv = buildEmploymentCsv([{
      employerName: "Smith, Jones & Co",
      payeReference: null,
      taxCode: null,
      grossPayPence: 100000,
      taxDeductedPence: 0,
      nicDeductedPence: 0,
      benefitsInKindPence: 0,
      expensesBenefitPence: 0,
      statutoryPaymentsPence: 0,
    }]);
    expect(csv).toContain('"Smith, Jones & Co"');
  });

  it("escapes property addresses with commas", () => {
    const csv = buildPropertyIrisCsv([{
      propertyAddress: "Flat 4, 12 High Street",
      rentReceivedPence: 500000,
      repairsPence: 0,
      agentFeesPence: 0,
      insurancePence: 0,
      legalFeesPence: 0,
      groundRentPence: 0,
      mortgageInterestPence: 0,
      otherExpensesPence: 0,
    }]);
    // The description field contains the comma so the whole field is quoted
    expect(csv).toContain('"Rent received — Flat 4, 12 High Street"');
  });

  it("escapes company names with double quotes", () => {
    const csv = buildDividendsCsv([{
      companyName: 'O\'Brien "Holdings" Ltd',
      shareClass: null,
      amountPence: 100000,
      taxCreditPence: 0,
    }]);
    expect(csv).toContain('"O\'Brien ""Holdings"" Ltd"');
  });
});

// ---------------------------------------------------------------------------
// Edge cases: Capital gains losses
// ---------------------------------------------------------------------------

describe("Capital gains losses", () => {
  it("shows negative gain (loss) correctly", () => {
    const csv = buildCapitalGainsCsv([{
      assetDescription: "Shares",
      category: "shares",
      acquisitionDate: new Date("2024-01-10"),
      acquisitionCostPence: 500000,
      disposalDate: new Date("2025-06-20"),
      disposalProceedsPence: 300000,
      allowableCostsPence: 10000,
    }]);
    const rows = parseCsvRows(csv);
    // Loss = 300000 - 500000 - 10000 = -210000 pence = -£2100.00
    expect(rows[1][7]).toBe("-2100.00");
  });

  it("handles null dates gracefully", () => {
    const csv = buildCapitalGainsCsv([{
      assetDescription: "Crypto",
      category: "crypto",
      acquisitionDate: null,
      acquisitionCostPence: 100000,
      disposalDate: null,
      disposalProceedsPence: 200000,
      allowableCostsPence: 0,
    }]);
    const rows = parseCsvRows(csv);
    expect(rows[1][2]).toBe(""); // no acquisition date
    expect(rows[1][4]).toBe(""); // no disposal date
    expect(rows[1][7]).toBe("1000.00");
  });
});

// ---------------------------------------------------------------------------
// Summary CSV: Tax credits & reliefs
// ---------------------------------------------------------------------------

describe("buildSummaryCsv — tax credits", () => {
  const personal = { utrNumber: "1111111111", nin: null, dateOfBirth: null, businessDescription: null };

  it("shows pension relief when present", () => {
    const sa = mockSa({
      estimatedTax: {
        ...mockSa().estimatedTax,
        pensionReliefPence: 200000,
        totalCreditsPence: 200000,
        totalTaxBeforeCreditsPence: 809580,
        balanceDuePence: 609580,
      },
    });
    const csv = buildSummaryCsv(sa, personal);
    expect(csv).toContain("Pension relief");
    expect(csv).toContain("-2000.00");
  });

  it("shows Gift Aid band extension when present", () => {
    const sa = mockSa({
      estimatedTax: {
        ...mockSa().estimatedTax,
        giftAidExtendPence: 125000,
        totalCreditsPence: 125000,
        totalTaxBeforeCreditsPence: 809580,
        balanceDuePence: 684580,
      },
    });
    const csv = buildSummaryCsv(sa, personal);
    expect(csv).toContain("Gift Aid basic rate band extension");
  });

  it("shows student loan when present", () => {
    const sa = mockSa({
      estimatedTax: {
        ...mockSa().estimatedTax,
        studentLoanPence: 50000,
        totalTaxBeforeCreditsPence: 859580,
        balanceDuePence: 859580,
      },
    });
    const csv = buildSummaryCsv(sa, personal);
    expect(csv).toContain("Student loan repayment");
    expect(csv).toContain("500.00");
  });

  it("shows tax already paid", () => {
    const sa = mockSa({
      estimatedTax: {
        ...mockSa().estimatedTax,
        taxAlreadyPaidPence: 300000,
        totalCreditsPence: 300000,
        totalTaxBeforeCreditsPence: 809580,
        balanceDuePence: 509580,
      },
    });
    const csv = buildSummaryCsv(sa, personal);
    expect(csv).toContain("Tax already paid");
  });

  it("shows employment income when present", () => {
    const sa = mockSa({
      estimatedTax: {
        ...mockSa().estimatedTax,
        employmentIncomePence: 3000000,
        savingsIncomePence: 100000,
        dividendsIncomePence: 200000,
        propertyIncomePence: 500000,
      },
    });
    const csv = buildSummaryCsv(sa, personal);
    expect(csv).toContain("Employment income");
    expect(csv).toContain("Savings interest");
    expect(csv).toContain("Dividend income");
    expect(csv).toContain("Property income");
  });
});

// ---------------------------------------------------------------------------
// Self-Employment CSVs
// ---------------------------------------------------------------------------

describe("buildSelfEmploymentIrisCsv", () => {
  it("maps expense categories to IRIS categories", () => {
    const csv = buildSelfEmploymentIrisCsv(mockSa());
    expect(csv).toContain("Turnover");
    expect(csv).toContain("Admin Costs"); // office → Admin Costs
    expect(csv).toContain("Travel Costs"); // travel → Travel Costs
  });

  it("includes mileage row when mileage > 0", () => {
    const csv = buildSelfEmploymentIrisCsv(mockSa());
    expect(csv).toContain("Mileage");
    expect(csv).toContain("Travel Costs");
  });
});

describe("buildSelfEmploymentGenericCsv", () => {
  it("produces Date, Description, Category, Amount format", () => {
    const csv = buildSelfEmploymentGenericCsv(mockSa());
    const rows = parseCsvRows(csv);
    expect(rows[0]).toEqual(["Date", "Description", "Category", "Amount"]);
  });

  it("shows negative amounts for expenses", () => {
    const csv = buildSelfEmploymentGenericCsv(mockSa());
    expect(csv).toContain("-1500.00"); // office expenses
  });
});

describe("buildSelfEmploymentSageCsv", () => {
  it("produces Sage journal format with nominal codes", () => {
    const csv = buildSelfEmploymentSageCsv(mockSa());
    const rows = parseCsvRows(csv);
    expect(rows[0]).toEqual(["Reference", "Date", "Description", "Nominal Code", "Debit (£)", "Credit (£)"]);
  });

  it("maps office expenses to 7100 nominal", () => {
    const csv = buildSelfEmploymentSageCsv(mockSa());
    expect(csv).toContain("7100"); // office
  });

  it("maps travel expenses to 7500 nominal", () => {
    const csv = buildSelfEmploymentSageCsv(mockSa());
    expect(csv).toContain("7500"); // travel
  });

  it("maps turnover to 4000 nominal", () => {
    const csv = buildSelfEmploymentSageCsv(mockSa());
    expect(csv).toContain("4000"); // turnover
  });

  it("shows turnover in Debit column", () => {
    const csv = buildSelfEmploymentSageCsv(mockSa());
    const rows = parseCsvRows(csv);
    // Row 1 should be turnover with debit
    expect(rows[1][0]).toBe("1"); // ref
    expect(rows[1][3]).toBe("4000"); // nominal
    expect(rows[1][4]).toBe("50000.00"); // debit
    expect(rows[1][5]).toBe(""); // no credit
  });

  it("shows expenses in Credit column", () => {
    const csv = buildSelfEmploymentSageCsv(mockSa());
    const rows = parseCsvRows(csv);
    // Row 2 should be first expense in credit
    expect(rows[2][5]).toBe("1500.00"); // credit
    expect(rows[2][4]).toBe(""); // no debit
  });
});

// ---------------------------------------------------------------------------
// Summary CSV: Line ending format
// ---------------------------------------------------------------------------

describe("CSV format compliance", () => {
  it("uses \\r\\n line endings", () => {
    const csv = buildSummaryCsv(mockSa(), { utrNumber: null, nin: null, dateOfBirth: null, businessDescription: null });
    expect(csv).toContain("\r\n");
    // Ensure it's not using just \n
    const lines = csv.split("\r\n");
    expect(lines.length).toBeGreaterThan(2);
  });

  it("each row ends with \\r\\n", () => {
    const csv = buildEmploymentCsv([{
      employerName: "Test",
      payeReference: "AB/123",
      taxCode: "1257L",
      grossPayPence: 100000,
      taxDeductedPence: 0,
      nicDeductedPence: 0,
      benefitsInKindPence: 0,
      expensesBenefitPence: 0,
      statutoryPaymentsPence: 0,
    }]);
    // Each line except last should end with \r\n
    expect(csv.endsWith("\r\n")).toBe(true);
  });
});
