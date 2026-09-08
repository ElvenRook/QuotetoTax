"use client";

import { useCallback, useEffect, useState } from "react";
import { Calculator, Download, ChevronDown, ChevronUp, FileText, Landmark, Car, Banknote, AlertCircle, Package } from "lucide-react";
import { PageHeader, Card, EmptyState, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { MoneyInput } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";
import { cn } from "@/lib/cn";
import { PersonalDetailsSection } from "./PersonalDetailsSection";
import { EmploymentSection } from "./EmploymentSection";
import { PropertySection } from "./PropertySection";
import { SavingsSection } from "./SavingsSection";
import { DividendsSection } from "./DividendsSection";
import { CapitalGainsSection } from "./CapitalGainsSection";
import { PensionsGiftAidSection } from "./PensionsGiftAidSection";
import { CapitalAllowancesSection } from "./CapitalAllowancesSection";

// ---------------------------------------------------------------------------
// Types matching the server response
// ---------------------------------------------------------------------------

interface Sa103Box {
  boxNumber: string;
  description: string;
  amountPence: number;
}

interface ExpenseByCategory {
  hmrcCategoryId: string;
  hmrcCategoryName: string;
  hmrcCategoryCode: string;
  amountPence: number;
}

interface MileageBreakdown {
  totalMiles: number;
  totalAmountPence: number;
  byVehicleType: Record<string, { miles: number; amountPence: number }>;
}

interface CisSummary {
  totalDeductionsPence: number;
  count: number;
}

interface EstimatedTax {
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
  pensionReliefPence: number;
  marriageAllowancePence: number;
  studentLoanPence: number;
  giftAidExtendPence: number;
  taxAlreadyPaidPence: number;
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

interface SelfAssessmentResult {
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
  sa103Boxes: Sa103Box[];
  estimatedTax: EstimatedTax;
  invoiceCount: number;
  expenseCount: number;
  mileageEntryCount: number;
}

interface TaxAdjustments {
  employmentIncome: number;
  savingsIncome: number;
  dividendsIncome: number;
  propertyIncome: number;
  pensionContributions: number;
  marriageAllowance: number;
  studentLoan: number;
  giftAid: number;
  taxAlreadyPaid: number;
}

const DEFAULT_ADJUSTMENTS: TaxAdjustments = {
  employmentIncome: 0,
  savingsIncome: 0,
  dividendsIncome: 0,
  propertyIncome: 0,
  pensionContributions: 0,
  marriageAllowance: 0,
  studentLoan: 0,
  giftAid: 0,
  taxAlreadyPaid: 0,
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function currentTaxYear(): number {
  const now = new Date();
  const month = now.getMonth();
  const day = now.getDate();
  const year = now.getFullYear();
  const isBeforeApril6 = month < 3 || (month === 3 && day < 6);
  return isBeforeApril6 ? year : year + 1;
}

function taxYearOptions(): Array<{ value: number; label: string }> {
  const current = currentTaxYear();
  const options: Array<{ value: number; label: string }> = [];
  for (let y = current; y > current - 5; y--) {
    options.push({ value: y, label: `${y - 1}/${String(y).slice(2)}` });
  }
  return options;
}

function pct(value: number, total: number): string {
  if (total === 0) return "0%";
  return `${((value / total) * 100).toFixed(1)}%`;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function SelfAssessmentPage() {
  const [taxYear, setTaxYear] = useState(currentTaxYear);
  const [accountingMethod, setAccountingMethod] = useState<"cash" | "accruals">("cash");
  const [adjustments, setAdjustments] = useState<TaxAdjustments>(DEFAULT_ADJUSTMENTS);
  const [result, setResult] = useState<SelfAssessmentResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Load persisted adjustments when tax year changes
  useEffect(() => {
    let cancelled = false;
    async function loadAdjustments() {
      try {
        const res = await clientApi<{ employmentIncome: number; savingsIncome: number; dividendsIncome: number; propertyIncome: number; pensionContributions: number; marriageAllowance: number; studentLoan: number; giftAid: number; taxAlreadyPaid: number }>(`/api/self-assessment/${taxYear}/adjustments`);
        if (cancelled) return;
        setAdjustments({
          employmentIncome: res.employmentIncome ?? 0,
          savingsIncome: res.savingsIncome ?? 0,
          dividendsIncome: res.dividendsIncome ?? 0,
          propertyIncome: res.propertyIncome ?? 0,
          pensionContributions: res.pensionContributions ?? 0,
          marriageAllowance: res.marriageAllowance ?? 0,
          studentLoan: res.studentLoan ?? 0,
          giftAid: res.giftAid ?? 0,
          taxAlreadyPaid: res.taxAlreadyPaid ?? 0,
        });
      } catch {
        // Ignore errors on load - adjustments default to zero
      }
    }
    void loadAdjustments();
    return () => { cancelled = true; };
  }, [taxYear]);

  const buildUrl = useCallback(() => {
    const params = new URLSearchParams({ method: accountingMethod });
    for (const [k, v] of Object.entries(adjustments)) {
      if (v > 0) params.set(k, String(v));
    }
    return `/api/self-assessment/${taxYear}?${params.toString()}`;
  }, [taxYear, accountingMethod, adjustments]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await clientApi<SelfAssessmentResult>(buildUrl());
        if (cancelled) return;
        setResult(res);
      } catch (e) {
        if (!cancelled) setError(errorMessage(e, "Failed to load self-assessment"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [buildUrl]);

  // Auto-save adjustments to DB when they change (debounced)
  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        await clientApi(`/api/self-assessment/${taxYear}/adjustments`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(adjustments),
        });
      } catch {
        // Silently fail - adjustments are still in local state
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [adjustments, taxYear]);

  function handleExport() {
    const params = new URLSearchParams({ method: accountingMethod });
    for (const [k, v] of Object.entries(adjustments)) {
      if (v > 0) params.set(k, String(v));
    }
    window.open(`/api/self-assessment/${taxYear}/export?${params.toString()}`, "_blank", "noopener,noreferrer");
  }

  function handleTaxPackDownload() {
    window.open(`/api/self-assessment/${taxYear}/tax-pack?method=${accountingMethod}`, "_blank", "noopener,noreferrer");
  }

  function updateAdjustment(key: keyof TaxAdjustments, value: number) {
    setAdjustments((prev) => ({ ...prev, [key]: value }));
  }

  const _hasAdjustments = Object.values(adjustments).some((v) => v > 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Self Assessment"
        description="SA103 Self-Employment summary for your tax return"
        icon={<Calculator className="size-6" />}
        actions={
          result ? (
            <div className="flex gap-2">
              <Button variant="secondary" size="md" icon={<Download className="size-4" aria-hidden />} onClick={handleExport}>
                Export CSV
              </Button>
              <Button variant="primary" size="md" icon={<Package className="size-4" aria-hidden />} onClick={handleTaxPackDownload}>
                Download Tax Pack
              </Button>
            </div>
          ) : undefined
        }
      />

      {/* Controls */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-500">Tax Year</span>
            <select
              value={taxYear}
              onChange={(e) => setTaxYear(Number(e.target.value))}
              className="h-10 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 text-sm text-slate-900 dark:text-zinc-100 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
            >
              {taxYearOptions().map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-500">Accounting</span>
            <select
              value={accountingMethod}
              onChange={(e) => setAccountingMethod(e.target.value as "cash" | "accruals")}
              className="h-10 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 text-sm text-slate-900 dark:text-zinc-100 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
            >
              <option value="cash">Cash basis</option>
              <option value="accruals">Accruals basis</option>
            </select>
          </label>
        </div>
      </Card>

      {/* Tax Adjustments */}
      <TaxAdjustmentsPanel adjustments={adjustments} onUpdate={updateAdjustment} />

      {/* Supplementary Data Sections */}
      <div className="space-y-4">
        <PersonalDetailsSection taxYear={taxYear} />
        <EmploymentSection taxYear={taxYear} />
        <PropertySection taxYear={taxYear} />
        <SavingsSection taxYear={taxYear} />
        <DividendsSection taxYear={taxYear} />
        <CapitalGainsSection taxYear={taxYear} />
        <PensionsGiftAidSection taxYear={taxYear} />
        <CapitalAllowancesSection taxYear={taxYear} />
      </div>

      {/* Error */}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div className="flex items-center justify-center py-12">
          <Spinner />
        </div>
      )}

      {/* Empty state */}
      {!loading && !error && !result && (
        <EmptyState
          icon={<Calculator className="size-6" />}
          title="No data available"
          description="Select a tax year to view your Self Assessment summary."
        />
      )}

      {/* Results */}
      {!loading && result && <SelfAssessmentContent result={result} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tax Adjustments Panel
// ---------------------------------------------------------------------------

function TaxAdjustmentsPanel({
  adjustments,
  onUpdate,
}: {
  adjustments: TaxAdjustments;
  onUpdate: (key: keyof TaxAdjustments, value: number) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const hasAny = Object.values(adjustments).some((v) => v > 0);

  return (
    <Card className="overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center justify-between border-b border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-900/50 px-4 py-3 text-left"
      >
        <div className="flex items-center gap-2">
          <Banknote className="size-4 text-slate-500 dark:text-zinc-500" />
          <div>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Tax Adjustments</h2>
            <p className="text-xs text-slate-500 dark:text-zinc-500">
              {hasAny ? "Adjustments applied" : "Add other income, pension, payments, etc."}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {hasAny && (
            <span className="rounded-full bg-primary-100 px-2 py-0.5 text-xs font-semibold text-primary-700">
              Active
            </span>
          )}
          {expanded ? <ChevronUp className="size-5 text-slate-400 dark:text-zinc-500" /> : <ChevronDown className="size-5 text-slate-400 dark:text-zinc-500" />}
        </div>
      </button>
      {expanded && (
        <div className="space-y-4 p-4">
          <p className="text-xs text-slate-500 dark:text-zinc-500">
            Enter additional information to get a more accurate tax estimate. All fields are optional.
          </p>

          {/* Other Income */}
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-500">Other Income</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <AdjustmentField label="Employment income (PAYE)" value={adjustments.employmentIncome} onChange={(v) => onUpdate("employmentIncome", v)} hint="From your P60" />
              <AdjustmentField label="Savings interest" value={adjustments.savingsIncome} onChange={(v) => onUpdate("savingsIncome", v)} hint="Bank interest received" />
              <AdjustmentField label="Dividend income" value={adjustments.dividendsIncome} onChange={(v) => onUpdate("dividendsIncome", v)} hint="From shares/funds" />
              <AdjustmentField label="Property/rental income" value={adjustments.propertyIncome} onChange={(v) => onUpdate("propertyIncome", v)} hint="UK property income" />
            </div>
          </div>

          {/* Tax Reliefs */}
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-500">Tax Reliefs</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <AdjustmentField label="Personal pension contributions" value={adjustments.pensionContributions} onChange={(v) => onUpdate("pensionContributions", v)} hint="Amount you paid into a personal pension" />
              <AdjustmentField label="Marriage Allowance" value={adjustments.marriageAllowance} onChange={(v) => onUpdate("marriageAllowance", v)} hint="Tick if claiming £126 from spouse" isToggle />
              <AdjustmentField label="Gift Aid donations" value={adjustments.giftAid} onChange={(v) => onUpdate("giftAid", v)} hint="Extends basic rate band by 25%" />
              <AdjustmentField label="Student loan repayment" value={adjustments.studentLoan} onChange={(v) => onUpdate("studentLoan", v)} hint="Plan 2: 9% above £27,295" />
            </div>
          </div>

          {/* Tax Already Paid */}
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-500">Tax Already Paid</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <AdjustmentField label="PAYE tax deducted" value={adjustments.taxAlreadyPaid} onChange={(v) => onUpdate("taxAlreadyPaid", v)} hint="Total tax already paid via employment" />
            </div>
          </div>

          <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-3">
            <div className="flex items-start gap-2">
              <AlertCircle className="size-4 shrink-0 text-amber-600 mt-0.5" />
              <p className="text-xs text-amber-700 dark:text-amber-300">
                This is an estimate based on HMRC standard rates. Your actual tax bill may differ due to
                capital gains, overseas income, benefits in kind, or other factors. Always consult your accountant.
              </p>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}

function AdjustmentField({
  label,
  value,
  onChange,
  hint,
  isToggle,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  hint?: string;
  isToggle?: boolean;
}) {
  if (isToggle) {
    return (
      <label className="flex items-center gap-3 rounded-lg border border-slate-200 dark:border-zinc-700 p-3">
        <input
          type="checkbox"
          checked={value > 0}
          onChange={(e) => onChange(e.target.checked ? 126_00 : 0)}
          className="size-4 rounded border-slate-300 dark:border-zinc-700 text-primary-600 focus:ring-primary-500"
        />
        <div>
          <span className="text-sm font-medium text-slate-700 dark:text-zinc-300">{label}</span>
          {hint && <p className="text-xs text-slate-500 dark:text-zinc-500">{hint}</p>}
        </div>
      </label>
    );
  }
  return (
    <div>
      <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-zinc-300">{label}</label>
      {hint && <p className="mb-1 text-xs text-slate-500 dark:text-zinc-500">{hint}</p>}
      <MoneyInput valuePence={value} onChange={(v) => onChange(v ?? 0)} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Results content
// ---------------------------------------------------------------------------

function SelfAssessmentContent({
  result,
}: {
  result: SelfAssessmentResult;
  hasAdjustments?: boolean;
}) {
  const [showExpenses, setShowExpenses] = useState(false);
  const [showMileage, setShowMileage] = useState(false);
  const [showTax, setShowTax] = useState(true);

  const et = result.estimatedTax;
  const hasOtherIncome = et.employmentIncomePence > 0 || et.savingsIncomePence > 0 || et.dividendsIncomePence > 0 || et.propertyIncomePence > 0;

  return (
    <>
      {/* Summary cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryCard label="Net Profit" value={result.netProfitPence} icon={<FileText className="size-5" />} />
        <SummaryCard label="Total Expenses" value={result.totalExpensesPence + result.mileage.totalAmountPence} icon={<Calculator className="size-5" />} />
        <SummaryCard
          label={et.balanceDuePence > 0 ? "Balance Due" : et.balanceDuePence < 0 ? "Refund Due" : "No Tax Due"}
          value={et.balanceDuePence}
          icon={<Landmark className="size-5" />}
          highlight={et.balanceDuePence > 0}
          negative={et.balanceDuePence < 0}
        />
        <SummaryCard label="Total Tax + NIC" value={et.totalTaxBeforeCreditsPence} icon={<Calculator className="size-5" />} />
      </div>

      {/* SA103 Box Summary */}
      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-900/50 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">SA103 Short — Box Values</h2>
          <p className="text-xs text-slate-500 dark:text-zinc-500">
            {result.taxYearLabel} ({result.startDate.split("T")[0]} to {result.endDate.split("T")[0]})
          </p>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-zinc-800">
          {result.sa103Boxes.map((box) => (
            <div key={box.boxNumber} className="flex items-center justify-between px-4 py-3">
              <div className="min-w-0 flex-1">
                <span className="mr-2 inline-flex size-6 shrink-0 items-center justify-center rounded bg-primary-100 text-xs font-bold text-primary-700">
                  {box.boxNumber}
                </span>
                <span className="text-sm text-slate-700 dark:text-zinc-300">{box.description}</span>
              </div>
              <span className={cn(
                "shrink-0 text-sm font-medium tabular-nums",
                box.amountPence < 0 ? "text-red-600" : "text-slate-900 dark:text-zinc-100",
              )}>
                {formatPenceAsGBP(box.amountPence)}
              </span>
            </div>
          ))}
        </div>
      </Card>

      {/* Expense breakdown (collapsible) */}
      {result.expenseCategories.length > 0 && (
        <Card className="overflow-hidden">
          <button
            type="button"
            onClick={() => setShowExpenses(!showExpenses)}
            className="flex w-full items-center justify-between border-b border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-900/50 px-4 py-3 text-left"
          >
            <div>
              <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">
                Expense Breakdown by HMRC Category
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-500">{result.expenseCount} expense item(s)</p>
            </div>
            {showExpenses ? <ChevronUp className="size-5 text-slate-400 dark:text-zinc-500" /> : <ChevronDown className="size-5 text-slate-400 dark:text-zinc-500" />}
          </button>
          {showExpenses && (
            <div className="divide-y divide-slate-100 dark:divide-zinc-800">
              {result.expenseCategories.map((cat) => (
                <div key={cat.hmrcCategoryId} className="flex items-center justify-between px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <span className="text-sm text-slate-700 dark:text-zinc-300">{cat.hmrcCategoryName}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-slate-500 dark:text-zinc-500">{pct(cat.amountPence, result.totalExpensesPence)}</span>
                    <span className="text-sm font-medium tabular-nums text-slate-900 dark:text-zinc-100">{formatPenceAsGBP(cat.amountPence)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Mileage breakdown (collapsible) */}
      {result.mileage.totalMiles > 0 && (
        <Card className="overflow-hidden">
          <button
            type="button"
            onClick={() => setShowMileage(!showMileage)}
            className="flex w-full items-center justify-between border-b border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-900/50 px-4 py-3 text-left"
          >
            <div>
              <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">
                Mileage (HMRC AMAP)
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-500">{result.mileage.totalMiles.toFixed(1)} total miles</p>
            </div>
            {showMileage ? <ChevronUp className="size-5 text-slate-400 dark:text-zinc-500" /> : <ChevronDown className="size-5 text-slate-400 dark:text-zinc-500" />}
          </button>
          {showMileage && (
            <div className="divide-y divide-slate-100 dark:divide-zinc-800">
              {Object.entries(result.mileage.byVehicleType).map(([vt, data]) => (
                <div key={vt} className="flex items-center justify-between px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <span className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-zinc-300">
                      <Car className="size-4 text-slate-400 dark:text-zinc-500" />
                      {vt.charAt(0).toUpperCase() + vt.slice(1)}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-slate-500 dark:text-zinc-500">{data.miles.toFixed(1)} miles</span>
                    <span className="text-sm font-medium tabular-nums text-slate-900 dark:text-zinc-100">{formatPenceAsGBP(data.amountPence)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* CIS deductions */}
      {result.cis.count > 0 && (
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300">
              <Landmark className="size-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-800 dark:text-zinc-200">CIS Deductions</p>
              <p className="text-xs text-slate-500 dark:text-zinc-500">{result.cis.count} deduction(s) recorded</p>
            </div>
            <span className="text-sm font-semibold tabular-nums text-slate-900 dark:text-zinc-100">
              {formatPenceAsGBP(result.cis.totalDeductionsPence)}
            </span>
          </div>
        </Card>
      )}

      {/* Full Tax Estimate (always shown when expanded by default) */}
      <Card className="overflow-hidden">
        <button
          type="button"
          onClick={() => setShowTax(!showTax)}
          className="flex w-full items-center justify-between border-b border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-900/50 px-4 py-3 text-left"
        >
          <div>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">
              Tax Estimate
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-500">Income tax + National Insurance</p>
          </div>
          {showTax ? <ChevronUp className="size-5 text-slate-400 dark:text-zinc-500" /> : <ChevronDown className="size-5 text-slate-400 dark:text-zinc-500" />}
        </button>
        {showTax && (
          <div className="space-y-4 p-4">
            {/* Income breakdown */}
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-500">Income</h3>
              <TaxRow label="Trading profit (self-employment)" value={et.tradingProfitPence} />
              {hasOtherIncome && (
                <>
                  {et.employmentIncomePence > 0 && <TaxRow label="Employment income" value={et.employmentIncomePence} />}
                  {et.savingsIncomePence > 0 && <TaxRow label="Savings interest" value={et.savingsIncomePence} />}
                  {et.dividendsIncomePence > 0 && <TaxRow label="Dividend income" value={et.dividendsIncomePence} />}
                  {et.propertyIncomePence > 0 && <TaxRow label="Property income" value={et.propertyIncomePence} />}
                </>
              )}
            </div>

            {/* Personal Allowance */}
            <div className="border-t border-slate-200 dark:border-zinc-700" />
            <div>
              <TaxRow label="Personal allowance" value={-et.personalAllowancePence} />
              {et.marriageAllowancePence > 0 && <TaxRow label="Marriage Allowance" value={-et.marriageAllowancePence} />}
              <TaxRow label="Taxable income" value={et.taxableIncomePence} bold />
            </div>

            {/* Below-threshold explanation */}
            {et.tradingProfitPence <= et.rates.personalAllowance && !hasOtherIncome && (
              <div className="rounded-lg bg-green-50 border border-green-200 p-3">
                <p className="text-sm font-medium text-green-800">No income tax due</p>
                <p className="mt-1 text-xs text-green-700">
                  Your trading profit ({formatPenceAsGBP(et.tradingProfitPence)}) is below the personal
                  allowance ({formatPenceAsGBP(et.rates.personalAllowance)}). You do not owe any income
                  tax for this tax year.
                </p>
              </div>
            )}

            {/* Income Tax */}
            {et.taxableIncomePence > 0 && (
              <>
                <div className="border-t border-slate-200 dark:border-zinc-700" />
                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-500">Income Tax</h3>
                  <TaxRow label="Income tax (20% / 40% / 45%)" value={et.incomeTaxPence} />
                </div>
              </>
            )}

            {/* National Insurance */}
            <div className="border-t border-slate-200 dark:border-zinc-700" />
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-500">National Insurance</h3>
              <TaxRow label={`Class 2 NIC (£${(et.rates.class2WeeklyPence / 100).toFixed(2)}/week)`} value={et.class2NicPence} />
              {et.class2NicPence === 0 && et.tradingProfitPence < et.rates.class2ThresholdPence && (
                <p className="mb-1 text-xs text-slate-500 dark:text-zinc-500">
                  Exempt — profits below {formatPenceAsGBP(et.rates.class2ThresholdPence)} threshold
                </p>
              )}
              <TaxRow label={`Class 4 NIC (${et.rates.class4Rate}% / ${et.rates.class4HigherRate}% higher)`} value={et.class4NicPence} />
              {et.class4NicPence === 0 && et.tradingProfitPence <= et.rates.class4Lower && (
                <p className="mb-1 text-xs text-slate-500 dark:text-zinc-500">
                  Exempt — profits at or below {formatPenceAsGBP(et.rates.class4Lower)} lower earnings limit
                </p>
              )}
              <TaxRow label="Total National Insurance" value={et.totalNicPence} bold />
            </div>

            {/* Student Loan */}
            {et.studentLoanPence > 0 && (
              <>
                <div className="border-t border-slate-200 dark:border-zinc-700" />
                <div>
                  <TaxRow label="Student loan repayment (Plan 2: 9%)" value={et.studentLoanPence} />
                </div>
              </>
            )}

            {/* Tax before credits */}
            <div className="border-t border-slate-200 dark:border-zinc-700" />
            <div>
              <TaxRow label="Total tax before credits" value={et.totalTaxBeforeCreditsPence} bold />
            </div>

            {/* Credits */}
            {et.totalCreditsPence > 0 && (
              <>
                <div className="border-t border-slate-200 dark:border-zinc-700" />
                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-500">Credits &amp; Payments</h3>
                  {et.pensionReliefPence > 0 && <TaxRow label={`Pension relief (${et.rates.pensionReliefRate}%)`} value={-et.pensionReliefPence} />}
                  {et.giftAidExtendPence > 0 && <TaxRow label="Gift Aid rate relief" value={-et.giftAidExtendPence} />}
                  {et.taxAlreadyPaidPence > 0 && <TaxRow label="Tax already paid (PAYE etc.)" value={-et.taxAlreadyPaidPence} />}
                  <TaxRow label="Total credits &amp; payments" value={-et.totalCreditsPence} />
                </div>
              </>
            )}

            {/* Balance due */}
            <div className="border-t border-slate-200 dark:border-zinc-700" />
            <div className={cn(
              "rounded-lg p-3",
              et.balanceDuePence > 0 ? "bg-primary-50" : et.balanceDuePence < 0 ? "bg-green-50" : "bg-slate-50 dark:bg-zinc-900/50",
            )}>
              <div className="flex items-center justify-between">
                <span className={cn(
                  "text-sm font-semibold",
                  et.balanceDuePence > 0 ? "text-primary-800" : et.balanceDuePence < 0 ? "text-green-800" : "text-slate-700 dark:text-zinc-300",
                )}>
                  {et.balanceDuePence > 0 ? "Amount you owe HMRC" : et.balanceDuePence < 0 ? "Overpayment (refund due)" : "No tax to pay"}
                </span>
                {et.balanceDuePence !== 0 && (
                  <span className={cn(
                    "text-lg font-bold tabular-nums",
                    et.balanceDuePence > 0 ? "text-primary-800" : "text-green-700",
                  )}>
                    {et.balanceDuePence < 0 ? "Refund: " : ""}{formatPenceAsGBP(Math.abs(et.balanceDuePence))}
                  </span>
                )}
              </div>
            </div>

            <p className="text-xs text-slate-500 dark:text-zinc-500">
              This estimate uses HMRC 2025/26 standard rates. Your actual tax bill may differ due to
              capital gains, overseas income, benefits in kind, or other factors. Consult your accountant.
            </p>
          </div>
        )}
      </Card>

      {/* Metadata */}
      <p className="text-xs text-slate-400 dark:text-zinc-500">
        {result.invoiceCount} invoice(s) · {result.expenseCount} expense(s) · {result.mileageEntryCount} mileage entries
        {result.cis.count > 0 && ` · ${result.cis.count} CIS deduction(s)`}
      </p>
    </>
  );
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function SummaryCard({
  label,
  value,
  icon,
  highlight,
  negative,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  highlight?: boolean;
  negative?: boolean;
}) {
  return (
    <Card className={cn("p-4", highlight && "border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30", negative && "border-green-200 bg-green-50")}>
      <div className="flex items-start justify-between">
        <div className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-lg",
          highlight ? "bg-amber-100 text-amber-700 dark:text-amber-300" : negative ? "bg-green-100 text-green-700" : "bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-zinc-500",
        )}>
          {icon}
        </div>
      </div>
      <p className="mt-3 text-xs font-medium text-slate-500 dark:text-zinc-500">{label}</p>
      <p className={cn(
        "mt-1 text-lg font-semibold tabular-nums",
        highlight ? "text-amber-800" : negative ? "text-green-700" : "text-slate-900 dark:text-zinc-100",
      )}>
        {negative && value < 0 ? "-" : ""}{formatPenceAsGBP(Math.abs(value))}
      </p>
    </Card>
  );
}

function TaxRow({ label, value, bold }: { label: string; value: number; bold?: boolean }) {
  return (
    <div className="flex items-center justify-between py-1">
      <span className={cn("text-sm", bold ? "font-semibold text-slate-800 dark:text-zinc-200" : "text-slate-600 dark:text-zinc-400")}>{label}</span>
      <span className={cn("text-sm tabular-nums", bold ? "font-semibold text-slate-900 dark:text-zinc-100" : "text-slate-700 dark:text-zinc-300")}>
        {value < 0 ? "-" : ""}{formatPenceAsGBP(Math.abs(value))}
      </span>
    </div>
  );
}
