"use client";

import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/display";
import { formatPenceAsGBP } from "@/lib/money";
import { cn } from "@/lib/cn";
import { clientApi, errorMessage } from "@/lib/client-api";
import type { ExportFormat } from "@/lib/export/csv-export";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface QuarterSummary {
  taxYear: number;
  quarter: number;
  startDate: string;
  endDate: string;
  deadline: string;
  status: string;
  incomePence: number;
  invoiceCount: number;
  expenseCategories: Array<{
    hmrcCategoryId: string;
    hmrcCategoryName: string;
    hmrcCategoryCode: string;
    amountPence: number;
  }>;
  totalExpensesPence: number;
  expenseCount: number;
  netPence: number;
}

interface YearToDateSummary {
  taxYear: number;
  quarters: QuarterSummary[];
  totalIncomePence: number;
  totalExpensesPence: number;
  totalNetPence: number;
}

const QUARTER_LABELS = ["Q1", "Q2", "Q3", "Q4"];

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function ExportPreviewModal({
  taxYear,
  quarter,
  mode,
  onConfirm,
  onClose,
}: {
  taxYear: number;
  quarter?: number;
  mode: "quarter" | "ytd";
  onConfirm: (format: ExportFormat) => void;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [quarterData, setQuarterData] = useState<QuarterSummary | null>(null);
  const [ytdData, setYtdData] = useState<YearToDateSummary | null>(null);
  const [format, setFormat] = useState<ExportFormat>("flonancial");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        if (mode === "quarter" && quarter) {
          const data = await clientApi<QuarterSummary>(`/api/export/preview?taxYear=${taxYear}&quarter=${quarter}`);
          if (cancelled) return;
          setQuarterData(data);
        } else {
          const data = await clientApi<YearToDateSummary>(`/api/export/preview?taxYear=${taxYear}`);
          if (cancelled) return;
          setYtdData(data);
        }
      } catch (e) {
        if (!cancelled) setError(errorMessage(e, "Failed to load preview"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [taxYear, quarter, mode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const title =
    mode === "quarter" && quarter
      ? `Export ${QUARTER_LABELS[quarter - 1]} ${taxYear - 1}/${String(taxYear).slice(-2)}`
      : `Export YTD ${taxYear - 1}/${String(taxYear).slice(-2)}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[85vh] supports-[max-height:85dvh]:max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex size-11 items-center justify-center rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close preview"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        {loading ? (
          <div className="flex justify-center py-10"><Spinner /></div>
        ) : error ? (
          <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        ) : mode === "quarter" && quarterData ? (
          <QuarterPreview data={quarterData} />
        ) : ytdData ? (
          <YtdPreview data={ytdData} />
        ) : null}

        {/* Format selector + download */}
        {!loading && !error && (
          <div className="mt-5 space-y-3 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap gap-3">
              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-zinc-300">
                <input
                  type="radio"
                  name="export-format"
                  value="flonancial"
                  checked={format === "flonancial"}
                  onChange={() => setFormat("flonancial")}
                  className="accent-primary-600"
                />
                flonancial CSV
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-zinc-300">
                <input
                  type="radio"
                  name="export-format"
                  value="generic"
                  checked={format === "generic"}
                  onChange={() => setFormat("generic")}
                  className="accent-primary-600"
                />
                Generic CSV
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={onClose}>Cancel</Button>
              <Button icon={<Download className="size-4" />} onClick={() => onConfirm(format)}>
                Download CSV
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sub-components for preview content
// ---------------------------------------------------------------------------

function QuarterPreview({ data }: { data: QuarterSummary }) {
  return (
    <div className="mt-4 space-y-3">
      <div className="flex items-center gap-3 text-sm text-slate-500 dark:text-zinc-400">
        <span>
          {new Date(data.startDate).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} –{" "}
          {new Date(data.endDate).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
        </span>
        <span>·</span>
        <span>{data.invoiceCount} invoice{data.invoiceCount !== 1 ? "s" : ""}</span>
        <span>·</span>
        <span>{data.expenseCount} expense{data.expenseCount !== 1 ? "s" : ""}</span>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <PreviewStat label="Income" value={formatPenceAsGBP(data.incomePence)} />
        <PreviewStat label="Expenses" value={formatPenceAsGBP(data.totalExpensesPence)} />
        <PreviewStat
          label="Net"
          value={formatPenceAsGBP(data.netPence)}
          positive={data.netPence >= 0}
        />
      </div>

      {data.expenseCategories.length > 0 && (
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400 uppercase tracking-wider mb-1">Expenses by category</p>
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {data.expenseCategories.map((cat) => (
              <div key={cat.hmrcCategoryId} className="flex items-center justify-between px-3 py-1.5">
                <span className="text-sm text-slate-700 dark:text-zinc-300">{cat.hmrcCategoryName}</span>
                <span className="text-sm font-medium text-slate-900">{formatPenceAsGBP(cat.amountPence)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function YtdPreview({ data }: { data: YearToDateSummary }) {
  return (
    <div className="mt-4 space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <PreviewStat label="Total Income" value={formatPenceAsGBP(data.totalIncomePence)} />
        <PreviewStat label="Total Expenses" value={formatPenceAsGBP(data.totalExpensesPence)} />
        <PreviewStat
          label="Net Profit/Loss"
          value={formatPenceAsGBP(data.totalNetPence)}
          positive={data.totalNetPence >= 0}
        />
      </div>

      <div>
        <p className="text-xs font-medium text-slate-500 dark:text-zinc-400 uppercase tracking-wider mb-1">Quarter breakdown</p>
        <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {data.quarters.map((q) => (
            <div key={q.quarter} className="flex items-center justify-between px-3 py-2">
              <div className="min-w-0">
                <span className="text-sm font-medium text-slate-800 dark:text-zinc-200">{QUARTER_LABELS[q.quarter - 1]}</span>
                <span className="ml-2 text-xs text-slate-500 dark:text-zinc-400">
                  {q.invoiceCount} inv · {q.expenseCount} exp
                </span>
              </div>
              <span className={cn("text-sm font-medium", q.netPence >= 0 ? "text-slate-900" : "text-red-700")}>
                {formatPenceAsGBP(q.netPence)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function PreviewStat({ label, value, positive }: { label: string; value: string; positive?: boolean }) {
  return (
    <div className="rounded-lg bg-slate-50 p-3">
      <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">{label}</p>
      <p className={cn("mt-0.5 text-lg font-semibold", positive === undefined ? "text-slate-900" : positive ? "text-green-700 dark:text-green-400" : "text-red-700")}>
        {value}
      </p>
    </div>
  );
}
