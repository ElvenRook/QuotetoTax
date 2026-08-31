"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, Landmark } from "lucide-react";
import { PageHeader, Card, EmptyState, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";
import { clientApi, errorMessage } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";

interface CisDeduction {
  id: string;
  invoiceId: string;
  amountPence: number;
  rate: number;
  deductionDate: string;
  notes: string | null;
  recordedAt: string;
}

interface CisSummary {
  year: number;
  totalDeductionsPence: number;
  totalDeductionsCount: number;
  byRate: Record<number, { amountPence: number; count: number }>;
}

function currentTaxYear(): number {
  const now = new Date();
  const month = now.getMonth();
  const day = now.getDate();
  const year = now.getFullYear();
  const isBeforeApril6 = month < 3 || (month === 3 && day < 6);
  return isBeforeApril6 ? year : year + 1;
}

/**
 * CIS Summary page — annual deductions total.
 * GAPROADMAP.md 5.1: CisSummaryPage — annual deductions total.
 */
export function CisSummaryPage() {
  const [deductions, setDeductions] = useState<CisDeduction[] | null>(null);
  const [summary, setSummary] = useState<CisSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const mountedRef = useRef(true);
  const [selectedYear, setSelectedYear] = useState(currentTaxYear());

  const loadData = useCallback(async () => {
    try {
      const [deductionsRes, summaryRes] = await Promise.all([
        clientApi<{ deductions: CisDeduction[] }>(`/api/cis/deductions?year=${selectedYear}`),
        clientApi<{ summary: CisSummary }>(`/api/cis/summary?year=${selectedYear}`),
      ]);
      if (!mountedRef.current) return;
      setDeductions(deductionsRes.deductions);
      setSummary(summaryRes.summary);
      setError(null);
    } catch (e) {
      if (mountedRef.current) setError(errorMessage(e, "Failed to load CIS data"));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [selectedYear]);

  useEffect(() => {
    mountedRef.current = true;
    void loadData();
    const onPageshow = () => void loadData();
    window.addEventListener("pageshow", onPageshow);
    return () => {
      mountedRef.current = false;
      window.removeEventListener("pageshow", onPageshow);
    };
  }, [loadData]);

  function handleExport() {
    window.open(`/api/cis/export?year=${selectedYear}`, "_blank");
  }

  const yearOptions = useMemo(() => {
    const cy = currentTaxYear();
    return [cy, cy - 1, cy - 2];
  }, []);

  if (loading) {
    return (
      <div>
        <h1 className="text-xl font-semibold text-slate-900">CIS Deductions</h1>
        <div className="flex justify-center py-16"><Spinner /></div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="CIS Deductions"
        description={summary ? `${summary.totalDeductionsCount} deduction${summary.totalDeductionsCount === 1 ? "" : "s"} · ${formatPenceAsGBP(summary.totalDeductionsPence)} total` : undefined}
        icon={<Landmark className="size-5" />}
        actions={
          <Button variant="secondary" icon={<Download className="size-4" />} onClick={handleExport}>
            Export CSV
          </Button>
        }
      />

      {/* Summary cards */}
      {summary && (
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Card className="px-4 py-3">
            <p className="text-xs font-medium text-slate-500">Total deductions</p>
            <p className="mt-1 text-lg font-semibold text-slate-900">{formatPenceAsGBP(summary.totalDeductionsPence)}</p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-xs font-medium text-slate-500">Number of deductions</p>
            <p className="mt-1 text-lg font-semibold text-slate-900">{summary.totalDeductionsCount}</p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-xs font-medium text-slate-500">By rate</p>
            <p className="mt-1 text-lg font-semibold text-slate-900">
              {Object.keys(summary.byRate).length > 0
                ? Object.entries(summary.byRate)
                    .map(([rate, data]) => `${(Number(rate) / 100).toFixed(1)}%: ${formatPenceAsGBP(data.amountPence)}`)
                    .join(", ")
                : "No deductions"}
            </p>
          </Card>
        </div>
      )}

      {/* Year filter */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="Tax year" htmlFor="year">
          <Select id="year" value={String(selectedYear)} onChange={(e) => setSelectedYear(Number(e.target.value))}>
            {yearOptions.map((y) => (
              <option key={y} value={y}>{y - 1}/{String(y).slice(-2)}</option>
            ))}
          </Select>
        </Field>
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      {/* Deduction list */}
      <div className="mt-4">
        {deductions === null ? (
          <div className="flex justify-center py-12"><Spinner /></div>
        ) : deductions.length === 0 ? (
          <EmptyState
            title="No CIS deductions recorded"
            description="CIS deductions are recorded from individual invoice pages when a contractor withholds money from your payment."
          />
        ) : (
          <Card>
            <div className="divide-y divide-slate-100">
              {deductions.map((d) => (
                <div key={d.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-800">
                      Invoice deduction
                    </p>
                    <p className="text-xs text-slate-500">
                      {new Date(d.deductionDate).toLocaleDateString("en-GB")} · {(d.rate / 100).toFixed(1)}% rate
                      {d.notes ? ` · ${d.notes}` : ""}
                    </p>
                  </div>
                  <span className="whitespace-nowrap text-sm font-medium text-slate-900">
                    {formatPenceAsGBP(d.amountPence)}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
