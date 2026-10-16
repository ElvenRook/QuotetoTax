"use client";

import { useState } from "react";
import { Calculator, ChevronDown, ChevronUp, FileText, Landmark, Car } from "lucide-react";
import { Card } from "@/components/ui/display";
import { formatPenceAsGBP } from "@/lib/money";
import { cn } from "@/lib/cn";
import type { SelfAssessmentResult } from "./types";
import { SummaryCard } from "./SummaryCard";
import { TaxRow } from "./TaxRow";
import { pct } from "./utils";

export function SelfAssessmentContent({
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
  const isCash = result.accountingMethod === "cash";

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

      {/* VAT treatment (VAT-registered only) — explains how VAT reaches the boxes */}
      {result.isVatRegistered && (
        <Card className="p-4">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">VAT treatment</h2>
          <p className="mt-1 text-xs text-text-muted">
            {isCash
              ? "Cash basis: income and expenses include VAT. The net VAT paid to, or repaid by, HMRC for the year is folded into the box values below."
              : "Traditional (accruals) accounting: income and expenses exclude recoverable VAT, so no net VAT line appears below."}
          </p>
          {isCash && result.vatAdjustmentKind && (
            <div className="mt-3 flex items-center justify-between rounded-lg bg-slate-50 dark:bg-zinc-900/50 px-3 py-2">
              <span className="text-sm text-slate-700 dark:text-zinc-300">
                {result.vatAdjustmentKind === "expense"
                  ? "Net VAT paid to HMRC (box 30)"
                  : "Net VAT repayment from HMRC (box 16)"}
              </span>
              <span className={cn(
                "text-sm font-semibold tabular-nums",
                result.vatAdjustmentPence > 0
                  ? "text-slate-900 dark:text-zinc-100"
                  : "text-green-700 dark:text-green-400",
              )}>
                {result.vatAdjustmentKind === "expense" ? "" : "−"}
                {formatPenceAsGBP(Math.abs(result.vatAdjustmentPence))}
              </span>
            </div>
          )}
          {isCash && result.expenseVatReclaimedPence > 0 && (
            <p className="mt-2 text-xs text-text-muted">
              Input VAT recorded on your expenses: {formatPenceAsGBP(result.expenseVatReclaimedPence)} (reclaimed via your VAT return — check the VAT page for the net figure).
            </p>
          )}
        </Card>
      )}

      {/* SA103 Box Summary */}
      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-900/50 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">SA103 Short — Box Values</h2>
          <p className="text-xs text-text-muted">
            {result.taxYearLabel} ({result.startDate.split("T")[0]} to {result.endDate.split("T")[0]}) ·{" "}
            {isCash ? "Cash basis" : "Traditional (accruals) accounting"}
            {result.isVatRegistered
              ? isCash
                ? " · Turnover includes VAT"
                : " · Turnover excludes recoverable VAT"
              : ""}{" "}
            · Auto-computed from your invoices and expenses
          </p>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-zinc-800">
          {result.sa103Boxes.map((box) => (
            <div key={box.boxNumber} className="flex items-center justify-between px-4 py-3">
              <div className="min-w-0 flex-1">
                <span className="mr-2 inline-flex size-6 shrink-0 items-center justify-center rounded bg-primary-100 text-xs font-bold text-primary-700 dark:text-primary-300">
                  {box.boxNumber}
                </span>
                <span className="text-sm text-slate-700 dark:text-zinc-300">{box.description}</span>
              </div>
              <span className={cn(
                "shrink-0 text-sm font-medium tabular-nums",
                box.amountPence < 0 ? "text-red-600 dark:text-red-400" : "text-slate-900 dark:text-zinc-100",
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
              <p className="text-xs text-text-muted">{result.expenseCount} expense item(s)</p>
            </div>
            {showExpenses ? <ChevronUp className="size-5 text-text-muted" /> : <ChevronDown className="size-5 text-text-muted" />}
          </button>
          {showExpenses && (
            <div className="divide-y divide-slate-100 dark:divide-zinc-800">
              {result.expenseCategories.map((cat) => (
                <div key={cat.hmrcCategoryId} className="flex items-center justify-between px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <span className="text-sm text-slate-700 dark:text-zinc-300">{cat.hmrcCategoryName}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-text-muted">{pct(cat.amountPence, result.totalExpensesPence)}</span>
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
              <p className="text-xs text-text-muted">{result.mileage.totalMiles.toFixed(1)} total miles</p>
            </div>
            {showMileage ? <ChevronUp className="size-5 text-text-muted" /> : <ChevronDown className="size-5 text-text-muted" />}
          </button>
          {showMileage && (
            <div className="divide-y divide-slate-100 dark:divide-zinc-800">
              {Object.entries(result.mileage.byVehicleType).map(([vt, data]) => (
                <div key={vt} className="flex items-center justify-between px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <span className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-zinc-300">
                      <Car className="size-4 text-text-muted" />
                      {vt.charAt(0).toUpperCase() + vt.slice(1)}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-text-muted">{data.miles.toFixed(1)} miles</span>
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
            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400 dark:text-amber-300">
              <Landmark className="size-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-800 dark:text-zinc-200">CIS Deductions</p>
              <p className="text-xs text-text-muted">{result.cis.count} deduction(s) recorded</p>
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
            <p className="text-xs text-text-muted">Income tax + National Insurance</p>
          </div>
          {showTax ? <ChevronUp className="size-5 text-text-muted" /> : <ChevronDown className="size-5 text-text-muted" />}
        </button>
        {showTax && (
          <div className="space-y-4 p-4">
            {/* Income breakdown */}
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">Income</h3>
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
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">Income Tax</h3>
                  <TaxRow label="Income tax (20% / 40% / 45%)" value={et.incomeTaxPence} />

                  {/* Tax Band Breakdown */}
                  {et.incomeTaxPence > 0 && (
                    <div className="mt-3 rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-900/50 p-3">
                      <p className="mb-2 text-[11px] font-medium text-slate-600 dark:text-zinc-400">How your income tax is calculated</p>
                      {(() => {
                        const bands: Array<{ label: string; rate: number; pence: number; color: string }> = [];
                        const tb = et.taxBreakdown;
                        // Non-savings income bands
                        if (tb.nonSavingsBasicPence > 0) bands.push({ label: `Non-savings at ${et.rates.basicRate}%`, rate: et.rates.basicRate, pence: tb.nonSavingsBasicPence, color: "bg-primary-500" });
                        if (tb.nonSavingsHigherPence > 0) bands.push({ label: `Non-savings at ${et.rates.higherRate}%`, rate: et.rates.higherRate, pence: tb.nonSavingsHigherPence, color: "bg-amber-500" });
                        if (tb.nonSavingsAdditionalPence > 0) bands.push({ label: `Non-savings at ${et.rates.additionalRate}%`, rate: et.rates.additionalRate, pence: tb.nonSavingsAdditionalPence, color: "bg-red-500" });
                        // Savings income bands
                        if (tb.savingsBasicPence > 0) bands.push({ label: `Savings at ${et.rates.savingsBasicRate}%`, rate: et.rates.savingsBasicRate, pence: tb.savingsBasicPence, color: "bg-teal-500" });
                        if (tb.savingsHigherPence > 0) bands.push({ label: `Savings at ${et.rates.higherRate}%`, rate: et.rates.higherRate, pence: tb.savingsHigherPence, color: "bg-cyan-600" });
                        if (tb.savingsAdditionalPence > 0) bands.push({ label: `Savings at ${et.rates.additionalRate}%`, rate: et.rates.additionalRate, pence: tb.savingsAdditionalPence, color: "bg-blue-600" });
                        // Dividend income bands
                        if (tb.dividendBasicPence > 0) bands.push({ label: `Dividends at ${et.rates.dividendBasicRate}%`, rate: et.rates.dividendBasicRate, pence: tb.dividendBasicPence, color: "bg-violet-500" });
                        if (tb.dividendHigherPence > 0) bands.push({ label: `Dividends at ${et.rates.dividendHigherRate}%`, rate: et.rates.dividendHigherRate, pence: tb.dividendHigherPence, color: "bg-purple-600" });
                        if (tb.dividendAdditionalPence > 0) bands.push({ label: `Dividends at ${et.rates.dividendAdditionalRate ?? 39.35}%`, rate: et.rates.dividendAdditionalRate ?? 39.35, pence: tb.dividendAdditionalPence, color: "bg-fuchsia-600" });

                        if (bands.length === 0) return null;

                        const maxPence = Math.max(...bands.map((b) => b.pence), 1);

                        return (
                          <div className="space-y-1.5">
                            {bands.map((b, i) => {
                              const barPct = Math.round((b.pence / maxPence) * 100);
                              return (
                                <div key={i} className="flex items-center gap-2">
                                  <div className="w-[140px] shrink-0 text-[10px] leading-tight text-slate-600 dark:text-zinc-400">{b.label}</div>
                                  <div className="h-3.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-zinc-700">
                                    <div className={`h-full rounded-full ${b.color}`} style={{ width: `${barPct}%` }} />
                                  </div>
                                  <div className="w-[70px] shrink-0 text-right text-[10px] font-medium text-slate-700 dark:text-zinc-300">{formatPenceAsGBP(b.pence)}</div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* National Insurance */}
            <div className="border-t border-slate-200 dark:border-zinc-700" />
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">National Insurance</h3>
              <TaxRow label={`Class 2 NIC (£${(et.rates.class2WeeklyPence / 100).toFixed(2)}/week)`} value={et.class2NicPence} />
              {et.class2NicPence === 0 && et.tradingProfitPence < et.rates.class2ThresholdPence && (
                <p className="mb-1 text-xs text-text-muted">
                  Exempt — profits below {formatPenceAsGBP(et.rates.class2ThresholdPence)} threshold
                </p>
              )}
              <TaxRow label={`Class 4 NIC (${et.rates.class4Rate}% / ${et.rates.class4HigherRate}% higher)`} value={et.class4NicPence} />
              {et.class4NicPence === 0 && et.tradingProfitPence <= et.rates.class4Lower && (
                <p className="mb-1 text-xs text-text-muted">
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
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">Credits &amp; Payments</h3>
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
              et.balanceDuePence > 0 ? "bg-primary-50 dark:bg-primary-900" : et.balanceDuePence < 0 ? "bg-green-50 dark:bg-green-950" : "bg-slate-50 dark:bg-zinc-900/50",
            )}>
              <div className="flex items-center justify-between">
                <span className={cn(
                  "text-sm font-semibold",
                  et.balanceDuePence > 0 ? "text-primary-800 dark:text-primary-300" : et.balanceDuePence < 0 ? "text-green-800 dark:text-green-300" : "text-slate-700 dark:text-zinc-300",
                )}>
                  {et.balanceDuePence > 0 ? "Amount you owe HMRC" : et.balanceDuePence < 0 ? "Overpayment (refund due)" : "No tax to pay"}
                </span>
                {et.balanceDuePence !== 0 && (
                  <span className={cn(
                    "text-lg font-bold tabular-nums",
                    et.balanceDuePence > 0 ? "text-primary-800 dark:text-primary-300" : "text-green-700 dark:text-green-400",
                  )}>
                    {et.balanceDuePence < 0 ? "Refund: " : ""}{formatPenceAsGBP(Math.abs(et.balanceDuePence))}
                  </span>
                )}
              </div>
            </div>

            <p className="text-xs text-text-muted">
              This estimate uses HMRC 2025/26 standard rates. Your actual tax bill may differ due to
              capital gains, overseas income, benefits in kind, or other factors. Consult your accountant.
            </p>
          </div>
        )}
      </Card>

      {/* Metadata */}
      <p className="text-xs text-text-muted">
        {result.invoiceCount} invoice(s) · {result.expenseCount} expense(s) · {result.mileageEntryCount} mileage entries
        {result.cis.count > 0 && ` · ${result.cis.count} CIS deduction(s)`}
      </p>
    </>
  );
}
