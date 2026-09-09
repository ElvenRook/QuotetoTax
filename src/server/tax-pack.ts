import "server-only";

/**
 * Tax Pack Export Engine
 *
 * Generates a ZIP file containing all CSVs an accountant needs to file a
 * complete UK Self Assessment tax return. Produces three flavours:
 *   - IRIS-compatible (Entry, Description, IRIS Category, Amount, Date)
 *   - Generic spreadsheet (Date, Description, Category, Amount)
 *   - Sage-compatible journals (Ref, Date, Description, Nominal Code, Debit, Credit)
 *
 * All amounts are integer pence internally, displayed as pounds with 2 dp.
 * Dates are DD/MM/YYYY throughout. UTF-8 encoding, \r\n line endings.
 */
import { PassThrough } from "stream";
import { ZipArchive } from "archiver";
import { db } from "@/server/db";
import { requireBusinessId } from "@/server/tax-helpers";
import {
  buildSelfAssessment,
  type SelfAssessmentResult,
  type TaxAdjustments,
} from "@/server/self-assessment";
import { exportMileageCsv } from "@/server/mileage";
import { exportCisCsv } from "@/server/cis";

// ---------------------------------------------------------------------------
// CSV helpers (internal)
// ---------------------------------------------------------------------------

function pence(n: number): string {
  return (n / 100).toFixed(2);
}

function csvEscape(field: string): string {
  if (/[,"\n\r]/.test(field)) {
    return `"${field.replace(/"/g, '""')}"`;
  }
  return field;
}

function ddmmmyyyy(d: Date | null): string {
  if (!d) return "";
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const yyyy = d.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function toRows(rows: string[][]): string {
  return rows.map((r) => r.map(csvEscape).join(",")).join("\r\n") + "\r\n";
}

// ---------------------------------------------------------------------------
// IRIS category mapping (HMRC code → IRIS category name)
// ---------------------------------------------------------------------------

const HMRC_TO_IRIS: Record<string, string> = {
  office: "Admin Costs",
  travel: "Travel Costs",
  interest: "Interest",
  premises: "Premises Running Costs",
  advertising: "Advertising Costs",
  subscriptions: "Admin Costs",
  telephone: "Admin Costs",
  software: "Admin Costs",
  clothing: "Admin Costs",
  staff: "Staff Costs",
  legal: "Professional Fees",
  goods: "Cost of Goods Bought",
  materials: "Cost of Goods Bought",
  cis: "CIS Payments of Subcontractors",
  repairs: "Maintenance Costs",
  bankcharges: "Financial Charges",
  insurance: "Premises Running Costs",
  baddebts: "Bad Debt",
  depreciation: "Depreciation",
  other: "Other",
  mileage: "Travel Costs",
};

// ---------------------------------------------------------------------------
// CSV 1: Enhanced Summary (SA103 boxes + personal details + tax estimate)
// ---------------------------------------------------------------------------

export function buildSummaryCsv(
  sa: SelfAssessmentResult,
  personalDetails: {
    utrNumber: string | null;
    nin: string | null;
    dateOfBirth: string | null;
    businessDescription: string | null;
  },
): string {
  const rows: string[][] = [];

  // Header
  rows.push(["SA103 Box", "Description", "Amount (£)"]);

  // Tax year info
  rows.push(["", `Tax Year: ${sa.taxYearLabel}`, ""]);
  rows.push(["", `Period: ${sa.startDate.split("T")[0]} to ${sa.endDate.split("T")[0]}`, ""]);
  rows.push(["", `Accounting: ${sa.accountingMethod === "cash" ? "Cash basis" : "Accruals basis"}`, ""]);
  rows.push(["", "", ""]);

  // Personal details
  rows.push(["", "PERSONAL DETAILS", ""]);
  if (personalDetails.utrNumber) rows.push(["", "UTR", personalDetails.utrNumber]);
  if (personalDetails.nin) rows.push(["", "National Insurance Number", personalDetails.nin]);
  if (personalDetails.dateOfBirth) rows.push(["", "Date of Birth", personalDetails.dateOfBirth]);
  if (personalDetails.businessDescription) rows.push(["", "Business Description", personalDetails.businessDescription]);
  rows.push(["", "", ""]);

  // SA103 boxes
  for (const box of sa.sa103Boxes) {
    rows.push([box.boxNumber, box.description, pence(box.amountPence)]);
  }
  rows.push(["", "", ""]);

  // Expense breakdown
  rows.push(["", "EXPENSE BREAKDOWN BY HMRC CATEGORY", ""]);
  for (const exp of sa.expenseCategories) {
    rows.push(["", exp.hmrcCategoryName, pence(exp.amountPence)]);
  }
  if (sa.mileage.totalAmountPence > 0) {
    rows.push(["", "Mileage (AMAP)", pence(sa.mileage.totalAmountPence)]);
  }
  rows.push(["", "", ""]);

  // Mileage breakdown
  rows.push(["", "MILEAGE BREAKDOWN", ""]);
  rows.push(["", `Total miles: ${sa.mileage.totalMiles.toFixed(1)}`, ""]);
  for (const [vt, data] of Object.entries(sa.mileage.byVehicleType)) {
    rows.push(["", `  ${vt}: ${data.miles.toFixed(1)} miles`, pence(data.amountPence)]);
  }
  rows.push(["", "", ""]);

  // CIS
  if (sa.cis.count > 0) {
    rows.push(["", "CIS DEDUCTIONS", ""]);
    rows.push(["", `${sa.cis.count} deduction(s)`, pence(sa.cis.totalDeductionsPence)]);
    rows.push(["", "", ""]);
  }

  // Rates used
  const rates = sa.estimatedTax.rates;
  rows.push(["", "TAX RATES USED", ""]);
  rows.push(["", `Personal Allowance: £${(rates.personalAllowance / 100).toFixed(0)}`, ""]);
  rows.push(["", `Basic rate: ${rates.basicRate}%`, ""]);
  rows.push(["", `Higher rate: ${rates.higherRate}%`, ""]);
  rows.push(["", `Additional rate: ${rates.additionalRate}%`, ""]);
  rows.push(["", `Class 4 NIC: ${rates.class4Rate}% / ${rates.class4HigherRate}% higher`, ""]);
  rows.push(["", `Class 2 NIC: Abolished from April 2024`, ""]);
  rows.push(["", `Dividend allowance: £500`, ""]);
  rows.push(["", `Personal savings allowance: £1,000 basic / £500 higher / £0 additional`, ""]);
  rows.push(["", "", ""]);

  // Tax estimate
  const et = sa.estimatedTax;
  const hasOtherIncome = et.employmentIncomePence > 0 || et.savingsIncomePence > 0 || et.dividendsIncomePence > 0 || et.propertyIncomePence > 0;
  rows.push(["", "TAX ESTIMATE", ""]);
  rows.push(["", "Trading profit", pence(et.tradingProfitPence)]);
  if (hasOtherIncome) {
    if (et.employmentIncomePence > 0) rows.push(["", "Employment income", pence(et.employmentIncomePence)]);
    if (et.savingsIncomePence > 0) rows.push(["", "Savings interest", pence(et.savingsIncomePence)]);
    if (et.dividendsIncomePence > 0) rows.push(["", "Dividend income", pence(et.dividendsIncomePence)]);
    if (et.propertyIncomePence > 0) rows.push(["", "Property income", pence(et.propertyIncomePence)]);
  }
  rows.push(["", "Personal allowance", pence(-et.personalAllowancePence)]);
  if (et.marriageAllowancePence > 0) rows.push(["", "Marriage Allowance", pence(-et.marriageAllowancePence)]);
  rows.push(["", "Taxable income", pence(et.taxableIncomePence)]);
  rows.push(["", "", ""]);
  rows.push(["", "Income Tax", pence(et.incomeTaxPence)]);
  rows.push(["", "Class 2 NIC (abolished from April 2024)", pence(0)]);
  rows.push(["", `Class 4 NIC (${rates.class4Rate}% / ${rates.class4HigherRate}% higher)`, pence(et.class4NicPence)]);
  if (et.studentLoanPence > 0) rows.push(["", "Student loan repayment", pence(et.studentLoanPence)]);
  rows.push(["", "Total tax before credits", pence(et.totalTaxBeforeCreditsPence)]);
  rows.push(["", "", ""]);
  rows.push(["", "CREDITS & PAYMENTS", ""]);
  if (et.pensionReliefPence > 0) rows.push(["", "Pension relief (additional higher/additional rate)", pence(-et.pensionReliefPence)]);
  if (et.giftAidExtendPence > 0) rows.push(["", "Gift Aid basic rate band extension", pence(et.giftAidExtendPence)]);
  if (et.taxAlreadyPaidPence > 0) rows.push(["", "Tax already paid", pence(-et.taxAlreadyPaidPence)]);
  rows.push(["", "Total credits", pence(-et.totalCreditsPence)]);
  rows.push(["", "", ""]);
  rows.push(["", "BALANCE DUE (estimate)", pence(et.balanceDuePence)]);

  return toRows(rows);
}

// ---------------------------------------------------------------------------
// CSV 2-3: Self-Employment — IRIS and Generic formats
// ---------------------------------------------------------------------------

export function buildSelfEmploymentIrisCsv(sa: SelfAssessmentResult): string {
  const rows: string[][] = [];
  rows.push(["Entry", "Description", "IRIS Category", "Amount", "Date"]);

  let entry = 1;

  // Income from invoices — use turnover as a single entry (we don't have per-invoice dates here)
  // The accountant can cross-reference with the generic CSV for per-line detail
  if (sa.turnoverPence > 0) {
    rows.push([String(entry++), "Turnover (total for period)", "Turnover", pence(sa.turnoverPence), ""]);
  }
  if (sa.otherBusinessIncomePence > 0) {
    rows.push([String(entry++), "Other business income", "Other Income", pence(sa.otherBusinessIncomePence), ""]);
  }

  // Expenses by HMRC category
  for (const exp of sa.expenseCategories) {
    if (exp.amountPence > 0) {
      const irisCategory = HMRC_TO_IRIS[exp.hmrcCategoryCode] ?? "Other";
      rows.push([String(entry++), exp.hmrcCategoryName, irisCategory, pence(-exp.amountPence), ""]);
    }
  }

  // Mileage
  if (sa.mileage.totalAmountPence > 0) {
    rows.push([String(entry++), `Mileage (${sa.mileage.totalMiles.toFixed(0)} miles)`, "Travel Costs", pence(-sa.mileage.totalAmountPence), ""]);
  }

  return toRows(rows);
}

export function buildSelfEmploymentGenericCsv(sa: SelfAssessmentResult): string {
  const rows: string[][] = [];
  rows.push(["Date", "Description", "Category", "Amount"]);

  if (sa.turnoverPence > 0) {
    rows.push(["", "Turnover (total for period)", "Income", pence(sa.turnoverPence)]);
  }
  if (sa.otherBusinessIncomePence > 0) {
    rows.push(["", "Other business income", "Income", pence(sa.otherBusinessIncomePence)]);
  }

  for (const exp of sa.expenseCategories) {
    if (exp.amountPence > 0) {
      rows.push(["", exp.hmrcCategoryName, "Expense", pence(-exp.amountPence)]);
    }
  }

  if (sa.mileage.totalAmountPence > 0) {
    rows.push(["", `Mileage (${sa.mileage.totalMiles.toFixed(0)} miles)`, "Expense", pence(-sa.mileage.totalAmountPence)]);
  }

  return toRows(rows);
}

export function buildSelfEmploymentSageCsv(sa: SelfAssessmentResult): string {
  const rows: string[][] = [];
  rows.push(["Reference", "Date", "Description", "Nominal Code", "Debit (£)", "Credit (£)"]);

  let ref = 1;

  if (sa.turnoverPence > 0) {
    rows.push([String(ref++), "", "Turnover", "4000", pence(sa.turnoverPence), ""]);
  }

  for (const exp of sa.expenseCategories) {
    if (exp.amountPence > 0) {
      const nominal = sageNominalCode(exp.hmrcCategoryCode);
      rows.push([String(ref++), "", exp.hmrcCategoryName, nominal, "", pence(exp.amountPence)]);
    }
  }

  if (sa.mileage.totalAmountPence > 0) {
    rows.push([String(ref++), "", `Mileage (${sa.mileage.totalMiles.toFixed(0)} miles)`, "7500", "", pence(sa.mileage.totalAmountPence)]);
  }

  return toRows(rows);
}

/** Map HMRC category code to a plausible Sage 50 nominal code. */
function sageNominalCode(code: string): string {
  const map: Record<string, string> = {
    office: "7100",
    travel: "7500",
    interest: "7520",
    premises: "7200",
    advertising: "7300",
    subscriptions: "7100",
    telephone: "7100",
    software: "7100",
    clothing: "7100",
    staff: "7400",
    legal: "7600",
    goods: "5000",
    materials: "5000",
    cis: "7400",
    repairs: "7200",
    bankcharges: "7520",
    insurance: "7200",
    baddebts: "7600",
    depreciation: "7800",
    other: "7900",
    mileage: "7500",
  };
  return map[code] ?? "7900";
}

// ---------------------------------------------------------------------------
// CSV 4-5: UK Property — IRIS and Generic formats
// ---------------------------------------------------------------------------

export function buildPropertyIrisCsv(properties: Array<{
  propertyAddress: string;
  rentReceivedPence: number;
  repairsPence: number;
  agentFeesPence: number;
  insurancePence: number;
  legalFeesPence: number;
  groundRentPence: number;
  mortgageInterestPence: number;
  otherExpensesPence: number;
}>): string {
  const rows: string[][] = [];
  rows.push(["Entry", "Description", "IRIS Category", "Amount", "Date"]);

  let entry = 1;

  for (const prop of properties) {
    const addr = prop.propertyAddress;
    if (prop.rentReceivedPence > 0) {
      rows.push([String(entry++), `Rent received — ${addr}`, "Rent", pence(prop.rentReceivedPence), ""]);
    }
    const expenses = [
      { amt: prop.repairsPence, cat: "Repairs", name: "Repairs" },
      { amt: prop.agentFeesPence, cat: "Management", name: "Letting agent fees" },
      { amt: prop.insurancePence, cat: "Insurance", name: "Insurance" },
      { amt: prop.legalFeesPence, cat: "Legal Costs", name: "Legal fees" },
      { amt: prop.groundRentPence, cat: "Ground rates", name: "Ground rent" },
      { amt: prop.mortgageInterestPence, cat: "Interest", name: "Mortgage interest" },
      { amt: prop.otherExpensesPence, cat: "Other", name: "Other property expenses" },
    ];
    for (const exp of expenses) {
      if (exp.amt > 0) {
        rows.push([String(entry++), `${exp.name} — ${addr}`, exp.cat, pence(-exp.amt), ""]);
      }
    }
  }

  return toRows(rows);
}

export function buildPropertyGenericCsv(properties: Array<{
  propertyAddress: string;
  rentReceivedPence: number;
  repairsPence: number;
  agentFeesPence: number;
  insurancePence: number;
  legalFeesPence: number;
  groundRentPence: number;
  mortgageInterestPence: number;
  otherExpensesPence: number;
}>): string {
  const rows: string[][] = [];
  rows.push(["Date", "Description", "Property", "Category", "Amount"]);

  for (const prop of properties) {
    const addr = prop.propertyAddress;
    if (prop.rentReceivedPence > 0) {
      rows.push(["", `Rent received`, addr, "Income", pence(prop.rentReceivedPence)]);
    }
    const expenses = [
      { amt: prop.repairsPence, name: "Repairs" },
      { amt: prop.agentFeesPence, name: "Letting agent fees" },
      { amt: prop.insurancePence, name: "Insurance" },
      { amt: prop.legalFeesPence, name: "Legal fees" },
      { amt: prop.groundRentPence, name: "Ground rent" },
      { amt: prop.mortgageInterestPence, name: "Mortgage interest" },
      { amt: prop.otherExpensesPence, name: "Other expenses" },
    ];
    for (const exp of expenses) {
      if (exp.amt > 0) {
        rows.push(["", exp.name, addr, "Expense", pence(-exp.amt)]);
      }
    }
  }

  return toRows(rows);
}

// ---------------------------------------------------------------------------
// CSV 6: Employment (SA102 data)
// ---------------------------------------------------------------------------

export function buildEmploymentCsv(employments: Array<{
  employerName: string;
  payeReference: string | null;
  taxCode: string | null;
  grossPayPence: number;
  taxDeductedPence: number;
  nicDeductedPence: number;
  benefitsInKindPence: number;
  expensesBenefitPence: number;
  statutoryPaymentsPence: number;
}>): string {
  const rows: string[][] = [];
  rows.push(["Employer Name", "PAYE Reference", "Tax Code", "Gross Pay (£)", "Tax Deducted (£)", "NIC Deducted (£)", "Benefits in Kind (£)", "Expenses Benefit (£)", "Statutory Payments (£)"]);

  for (const emp of employments) {
    rows.push([
      emp.employerName,
      emp.payeReference ?? "",
      emp.taxCode ?? "",
      pence(emp.grossPayPence),
      pence(emp.taxDeductedPence),
      pence(emp.nicDeductedPence),
      pence(emp.benefitsInKindPence),
      pence(emp.expensesBenefitPence),
      pence(emp.statutoryPaymentsPence),
    ]);
  }

  return toRows(rows);
}

// ---------------------------------------------------------------------------
// CSV 7: Savings Interest
// ---------------------------------------------------------------------------

export function buildSavingsCsv(savings: Array<{
  sourceName: string;
  accountType: string;
  grossAmountPence: number;
  taxDeductedPence: number;
}>): string {
  const rows: string[][] = [];
  rows.push(["Source", "Account Type", "Gross Amount (£)", "Tax Deducted (£)"]);

  const typeLabels: Record<string, string> = {
    TAXED_UK: "Taxed UK interest",
    UNTAXED_UK: "Untaxed UK interest",
    UNTAXED_FOREIGN: "Untaxed foreign interest",
  };

  for (const s of savings) {
    rows.push([
      s.sourceName,
      typeLabels[s.accountType] ?? s.accountType,
      pence(s.grossAmountPence),
      pence(s.taxDeductedPence),
    ]);
  }

  return toRows(rows);
}

// ---------------------------------------------------------------------------
// CSV 8: Dividends
// ---------------------------------------------------------------------------

export function buildDividendsCsv(dividends: Array<{
  companyName: string;
  shareClass: string | null;
  amountPence: number;
  taxCreditPence: number;
}>): string {
  const rows: string[][] = [];
  rows.push(["Company", "Share Class", "Dividend Amount (£)", "Tax Credit (£)"]);

  for (const d of dividends) {
    rows.push([
      d.companyName,
      d.shareClass ?? "",
      pence(d.amountPence),
      pence(d.taxCreditPence),
    ]);
  }

  return toRows(rows);
}

// ---------------------------------------------------------------------------
// CSV 9: Capital Gains (SA108 data)
// ---------------------------------------------------------------------------

export function buildCapitalGainsCsv(gains: Array<{
  assetDescription: string;
  category: string;
  acquisitionDate: Date | null;
  acquisitionCostPence: number;
  disposalDate: Date | null;
  disposalProceedsPence: number;
  allowableCostsPence: number;
}>): string {
  const rows: string[][] = [];
  rows.push(["Asset Description", "Category", "Acquisition Date", "Acquisition Cost (£)", "Disposal Date", "Disposal Proceeds (£)", "Allowable Costs (£)", "Gain/Loss (£)"]);

  for (const g of gains) {
    const gainLoss = g.disposalProceedsPence - g.acquisitionCostPence - g.allowableCostsPence;
    rows.push([
      g.assetDescription,
      g.category,
      ddmmmyyyy(g.acquisitionDate),
      pence(g.acquisitionCostPence),
      ddmmmyyyy(g.disposalDate),
      pence(g.disposalProceedsPence),
      pence(g.allowableCostsPence),
      pence(gainLoss),
    ]);
  }

  return toRows(rows);
}

// ---------------------------------------------------------------------------
// CSV 10: Capital Allowances
// ---------------------------------------------------------------------------

export function buildCapitalAllowancesCsv(claims: Array<{
  assetName: string;
  allowanceType: string;
  originalCostPence: number;
  poolValuePence: number;
  claimAmountPence: number;
}>): string {
  const rows: string[][] = [];
  rows.push(["Asset", "Allowance Type", "Original Cost (£)", "Pool Value (£)", "Allowance Claimed (£)"]);

  const typeLabels: Record<string, string> = {
    AIA: "Annual Investment Allowance (100%)",
    WDA_18: "Writing Down Allowance (18%)",
    WDA_6: "Writing Down Allowance (6%)",
    ZERO_EMISSION_VEHICLE: "Zero Emission Vehicle Allowance",
    ZERO_EMISSION_CAR: "Zero Emission Car Allowance",
    STRUCTURES: "Structures & Buildings Allowance",
    FIRST_YEAR: "First Year Allowance (100%)",
  };

  for (const c of claims) {
    rows.push([
      c.assetName,
      typeLabels[c.allowanceType] ?? c.allowanceType,
      pence(c.originalCostPence),
      pence(c.poolValuePence),
      pence(c.claimAmountPence),
    ]);
  }

  return toRows(rows);
}

// ---------------------------------------------------------------------------
// Main: Build the tax pack ZIP
// ---------------------------------------------------------------------------

export interface TaxPackOptions {
  ownerId: string;
  taxYear: number;
  accountingMethod?: string;
  adjustments?: Partial<TaxAdjustments>;
}

export async function buildTaxPack(options: TaxPackOptions): Promise<{ stream: PassThrough; filename: string }> {
  const { ownerId, taxYear, accountingMethod = "cash", adjustments } = options;

  const businessId = await requireBusinessId(ownerId);
  const taxYearLabel = `${taxYear - 1}/${String(taxYear).slice(2)}`;
  const filename = `TaxPack-${taxYearLabel.replace("/", "-")}.zip`;

  // Build the SA103 summary (includes income, expenses, mileage, CIS)
  const sa = await buildSelfAssessment(ownerId, taxYear, accountingMethod, adjustments);

  // Fetch personal details from BusinessSettings
  const settings = await db.businessSettings.findUnique({
    where: { businessId },
    select: { utrNumber: true, nin: true, dateOfBirth: true, businessDescription: true },
  });

  const personalDetails = {
    utrNumber: settings?.utrNumber ?? null,
    nin: settings?.nin ?? null,
    dateOfBirth: settings?.dateOfBirth ? ddmmmyyyy(settings.dateOfBirth) : null,
    businessDescription: settings?.businessDescription ?? null,
  };

  // Fetch supplementary data for the tax year
  const [employments, properties, savings, dividends, capitalGains, capitalAllowances] = await Promise.all([
    db.employmentIncome.findMany({ where: { businessId, taxYear }, orderBy: { createdAt: "asc" } }),
    db.propertyIncome.findMany({ where: { businessId, taxYear }, orderBy: { createdAt: "asc" } }),
    db.savingsIncome.findMany({ where: { businessId, taxYear }, orderBy: { createdAt: "asc" } }),
    db.dividendIncome.findMany({ where: { businessId, taxYear }, orderBy: { createdAt: "asc" } }),
    db.capitalGain.findMany({ where: { businessId, taxYear }, orderBy: { createdAt: "asc" } }),
    db.capitalAllowanceClaim.findMany({ where: { businessId, taxYear }, orderBy: { createdAt: "asc" } }),
  ]);

  // Convert BigInt fields to numbers for CSV generators
  const empData = employments.map((e) => ({
    employerName: e.employerName,
    payeReference: e.payeReference,
    taxCode: e.taxCode,
    grossPayPence: Number(e.grossPayPence),
    taxDeductedPence: Number(e.taxDeductedPence),
    nicDeductedPence: Number(e.nicDeductedPence),
    benefitsInKindPence: Number(e.benefitsInKindPence),
    expensesBenefitPence: Number(e.expensesBenefitPence),
    statutoryPaymentsPence: Number(e.statutoryPaymentsPence),
  }));

  const propData = properties.map((p) => ({
    propertyAddress: p.propertyAddress,
    rentReceivedPence: Number(p.rentReceivedPence),
    repairsPence: Number(p.repairsPence),
    agentFeesPence: Number(p.agentFeesPence),
    insurancePence: Number(p.insurancePence),
    legalFeesPence: Number(p.legalFeesPence),
    groundRentPence: Number(p.groundRentPence),
    mortgageInterestPence: Number(p.mortgageInterestPence),
    otherExpensesPence: Number(p.otherExpensesPence),
  }));

  const savData = savings.map((s) => ({
    sourceName: s.sourceName,
    accountType: s.accountType,
    grossAmountPence: Number(s.grossAmountPence),
    taxDeductedPence: Number(s.taxDeductedPence),
  }));

  const divData = dividends.map((d) => ({
    companyName: d.companyName,
    shareClass: d.shareClass,
    amountPence: Number(d.amountPence),
    taxCreditPence: Number(d.taxCreditPence),
  }));

  const cgData = capitalGains.map((g) => ({
    assetDescription: g.assetDescription,
    category: g.category,
    acquisitionDate: g.acquisitionDate,
    acquisitionCostPence: Number(g.acquisitionCostPence),
    disposalDate: g.disposalDate,
    disposalProceedsPence: Number(g.disposalProceedsPence),
    allowableCostsPence: Number(g.allowableCostsPence),
  }));

  const caData = capitalAllowances.map((c) => ({
    assetName: c.assetName,
    allowanceType: c.allowanceType,
    originalCostPence: Number(c.originalCostPence),
    poolValuePence: Number(c.poolValuePence),
    claimAmountPence: Number(c.claimAmountPence),
  }));

  // Build the ZIP
  const passThrough = new PassThrough();
  const archive = new ZipArchive({ zlib: { level: 6 } });

  archive.on("error", (err: Error) => {
    passThrough.destroy(err);
  });

  archive.pipe(passThrough);

  // 1. Summary
  archive.append(buildSummaryCsv(sa, personalDetails), { name: "01-TaxReturn-Summary.csv" });

  // 2-4. Self-Employment (three formats)
  archive.append(buildSelfEmploymentIrisCsv(sa), { name: "SelfEmployment/02-SelfEmployment-IRIS.csv" });
  archive.append(buildSelfEmploymentGenericCsv(sa), { name: "SelfEmployment/03-SelfEmployment-Generic.csv" });
  archive.append(buildSelfEmploymentSageCsv(sa), { name: "SelfEmployment/04-SelfEmployment-Sage.csv" });

  // 5-6. UK Property (two formats)
  if (propData.length > 0) {
    archive.append(buildPropertyIrisCsv(propData), { name: "UKProperty/05-UKProperty-IRIS.csv" });
    archive.append(buildPropertyGenericCsv(propData), { name: "UKProperty/06-UKProperty-Generic.csv" });
  }

  // 7. Employment
  if (empData.length > 0) {
    archive.append(buildEmploymentCsv(empData), { name: "07-Employment.csv" });
  }

  // 8. Savings
  if (savData.length > 0) {
    archive.append(buildSavingsCsv(savData), { name: "08-Savings.csv" });
  }

  // 9. Dividends
  if (divData.length > 0) {
    archive.append(buildDividendsCsv(divData), { name: "09-Dividends.csv" });
  }

  // 10. Capital Gains
  if (cgData.length > 0) {
    archive.append(buildCapitalGainsCsv(cgData), { name: "10-CapitalGains.csv" });
  }

  // 11. Capital Allowances
  if (caData.length > 0) {
    archive.append(buildCapitalAllowancesCsv(caData), { name: "11-CapitalAllowances.csv" });
  }

  // 12. Mileage + CIS (existing exports)
  const mileageCsv = await exportMileageCsv(ownerId, businessId, taxYear);
  const cisCsv = await exportCisCsv(ownerId, businessId, taxYear);
  const hasMileage = mileageCsv.split("\n").length > 2; // more than header + empty
  const hasCis = cisCsv.split("\n").length > 2;

  if (hasCis) {
    archive.append(cisCsv, { name: "12-CISDeductions.csv" });
  }
  if (hasMileage) {
    archive.append(mileageCsv, { name: "13-MileageLog.csv" });
  }

  await archive.finalize();

  return { stream: passThrough, filename };
}
