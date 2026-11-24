"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CalendarDays,
  Download,
  FileText,
  TrendingUp,
  TrendingDown,
  Eye,
} from "lucide-react";
import { Card, EmptyState, Spinner, PageHeader } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { formatPenceAsGBP } from "@/lib/money";
import { cn } from "@/lib/cn";
import { clientApi } from "@/lib/client-api";
import { ExportPreviewModal } from "@/components/dashboard/ExportPreviewModal";
import { XeroPeriodPush } from "@/components/integrations/XeroPeriodPush";
import { QboPeriodPush } from "@/components/integrations/QboPeriodPush";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { useRefreshOnFocus } from "@/components/ui/useRefreshOnFocus";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface TaxQuarterData {
  id: string;
  taxYear: number;
  quarter: number;
  startDate: string;
  endDate: string;
  deadline: string;
  status: string;
  _count: { expenses: number };
}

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

type ExportFormat = "flonancial" | "generic";

interface DownloadRecord {
  id: string;
  label: string;
  format: ExportFormat;
  quarter: number | null;
  taxYear: number;
  timestamp: number;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const QUARTER_LABELS = ["Q1", "Q2", "Q3", "Q4"];
const STATUS_COLORS: Record<string, string> = {
  OPEN: "bg-slate-100 text-slate-700",
  CURRENT: "bg-blue-100 text-blue-700",
  CLOSED: "bg-green-100 text-green-700",
  SUBMITTED: "bg-purple-100 text-purple-700",
};
const STATUS_DOT_COLORS: Record<string, string> = {
  OPEN: "bg-slate-400",
  CURRENT: "bg-blue-500",
  CLOSED: "bg-green-500",
  SUBMITTED: "bg-purple-500",
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function TaxQuartersDashboard() {
  const [selectedQuarterNum, setSelectedQuarterNum] = useState<number | null>(null);

  // Export state
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportTarget, setExportTarget] = useState<{ quarter: number; taxYear: number } | null>(null);
  const [exportType, setExportType] = useState<"quarter" | "ytd">("quarter");

  // Download history (client-side only, persisted in sessionStorage)
  const [downloads, setDownloads] = useState<DownloadRecord[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const stored = sessionStorage.getItem("tax-quarter-downloads");
      return stored ? (JSON.parse(stored) as DownloadRecord[]) : [];
    } catch { return []; }
  });

  const { data, error, loading, refetch } = useAsyncData<{ quarters: TaxQuarterData[]; ytd: YearToDateSummary }>(
    async (signal) => {
      const [quartersRes, ytdRes] = await Promise.all([
        clientApi<{ quarters: TaxQuarterData[]; currentYear: number; currentQuarter: number }>("/api/tax-quarters", { signal }),
        clientApi<YearToDateSummary>("/api/export/preview", { signal }),
      ]);
      return { quarters: quartersRes.quarters, ytd: ytdRes };
    },
    [],
  );
  useRefreshOnFocus(refetch);

  const quarters = useMemo(() => data?.quarters ?? [], [data?.quarters]);
  const ytd = data?.ytd ?? null;

  // Derive initial quarter selection from data (no effect needed)
  const initialQuarter = useMemo(() => {
    if (quarters.length === 0) return null;
    const current = quarters.find((q) => q.status === "CURRENT");
    return current?.quarter ?? quarters[0].quarter;
  }, [quarters]);
  const effectiveQuarterNum = selectedQuarterNum ?? initialQuarter;

  const selectedQuarter = (effectiveQuarterNum !== null && ytd)
    ? ytd.quarters.find((q) => q.quarter === effectiveQuarterNum) ?? null
    : null;

  // Persist downloads to sessionStorage
  useEffect(() => {
    if (downloads.length > 0) {
      try {
        sessionStorage.setItem("tax-quarter-downloads", JSON.stringify(downloads));
      } catch { /* ignore */ }
    }
  }, [downloads]);

  function recordDownload(label: string, format: ExportFormat, quarter: number | null, taxYear: number) {
    const record: DownloadRecord = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      label,
      format,
      quarter,
      taxYear,
      timestamp: Date.now(),
    };
    setDownloads((prev) => [record, ...prev].slice(0, 20));
  }

  function handleExportQuarter(quarter: number, taxYear: number) {
    setExportTarget({ quarter, taxYear });
    setExportType("quarter");
    setShowExportModal(true);
  }

  function handleExportYtd(taxYear: number) {
    setExportTarget({ quarter: 0, taxYear });
    setExportType("ytd");
    setShowExportModal(true);
  }

  function handleExportConfirm(format: ExportFormat) {
    if (!exportTarget) return;
    const url =
      exportType === "quarter"
        ? `/api/export/quarter?taxYear=${exportTarget.taxYear}&quarter=${exportTarget.quarter}&format=${format}`
        : `/api/export/ytd?taxYear=${exportTarget.taxYear}&format=${format}`;
    const label =
      exportType === "quarter"
        ? `${QUARTER_LABELS[exportTarget.quarter - 1]} ${exportTarget.taxYear - 1}/${String(exportTarget.taxYear).slice(-2)}`
        : `YTD ${exportTarget.taxYear - 1}/${String(exportTarget.taxYear).slice(-2)}`;

    // Trigger download via a hidden anchor
    const a = document.createElement("a");
    a.href = url;
    a.download = "";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    recordDownload(label, format, exportType === "quarter" ? exportTarget.quarter : null, exportTarget.taxYear);
    setShowExportModal(false);
    setExportTarget(null);
  }

  // ------- Derived state -------

  const currentTaxYear = ytd?.taxYear ?? quarters[0]?.taxYear ?? new Date().getFullYear();
  const yearLabel = ytd ? `${ytd.taxYear - 1}/${String(ytd.taxYear).slice(-2)}` : "";

  // ------- Render -------

  if (loading) {
    return (
      <div>
        <h1 className="text-xl font-semibold text-slate-900 dark:text-zinc-100">Tax Quarters</h1>
        <div className="flex justify-center py-16"><Spinner /></div>
      </div>
    );
  }

  if (quarters.length === 0) {
    return (
      <div>
        <PageHeader
          title="Tax Quarters"
          description="Track quarterly income and expenses for HMRC MTD."
        />
        <EmptyState
          title="No tax quarters configured"
          description="Go to Settings to create quarters for the current tax year."
          action={<Link href="/settings"><Button variant="secondary">Open settings</Button></Link>}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tax Quarters"
        description={`Tax year ${yearLabel}`}
        icon={<CalendarDays className="size-5" />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <XeroPeriodPush scope="YEAR" taxYear={currentTaxYear} compact />
            <QboPeriodPush scope="YEAR" taxYear={currentTaxYear} compact />
            <Button
              variant="secondary"
              icon={<Download className="size-4" />}
              onClick={() => handleExportYtd(currentTaxYear)}
            >
              Export YTD
            </Button>
          </div>
        }
      />

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      {/* ---- Quarter timeline ---- */}
      <Card>
        <div className="px-4 py-3 border-b border-slate-100">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Quarter Timeline</h2>
        </div>
        <div className="p-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {ytd?.quarters.map((q) => {
              const meta = quarters.find((tq) => tq.quarter === q.quarter);
              const isSelected = effectiveQuarterNum === q.quarter;
              return (
                <button
                  key={q.quarter}
                  type="button"
                  onClick={() => setSelectedQuarterNum(q.quarter)}
                  className={cn(
                    "flex flex-col rounded-xl border-2 p-4 text-left transition-all",
                    isSelected
                      ? "border-primary-500 bg-primary-50 shadow-sm dark:border-primary-400 dark:bg-primary-900"
                      : "border-slate-200 hover:border-slate-300 hover:bg-slate-50 dark:border-zinc-700 dark:hover:border-zinc-600 dark:hover:bg-zinc-800",
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-lg font-bold text-slate-900 dark:text-zinc-100">
                      {QUARTER_LABELS[q.quarter - 1]}
                    </span>
                    <span className={cn("size-2.5 rounded-full", STATUS_DOT_COLORS[q.status] ?? "bg-slate-300")} />
                  </div>
                  <p className={cn("mt-1 text-xs text-slate-500 dark:text-zinc-400", isSelected && "text-slate-600 dark:text-zinc-300")}>
                    {new Date(q.startDate).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} –{" "}
                    {new Date(q.endDate).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                  </p>
                  <div className="mt-2 flex items-baseline gap-1">
                    <span
                      className={cn(
                        "text-sm font-semibold",
                        q.netPence >= 0 ? "text-slate-900 dark:text-zinc-100" : "text-red-700 dark:text-red-300",
                      )}
                    >
                      {formatPenceAsGBP(q.netPence)}
                    </span>
                    <span className={cn("text-xs text-slate-500 dark:text-zinc-400", isSelected && "text-slate-600 dark:text-zinc-300")}>net</span>
                  </div>
                  {meta && (
                    <span className={cn("mt-2 inline-block w-fit rounded-full px-2 py-0.5 text-[10px] font-medium", STATUS_COLORS[meta.status] ?? "bg-slate-100 text-slate-700")}>
                      {meta.status}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </Card>

      {/* ---- YTD Summary ---- */}
      {ytd && (
        <div className="grid gap-4 sm:grid-cols-3">
          <Card className="p-4">
            <p className="text-xs font-medium text-slate-500 dark:text-zinc-400 uppercase tracking-wider">Total Income</p>
            <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-zinc-100">{formatPenceAsGBP(ytd.totalIncomePence)}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium text-slate-500 dark:text-zinc-400 uppercase tracking-wider">Total Expenses</p>
            <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-zinc-100">{formatPenceAsGBP(ytd.totalExpensesPence)}</p>
          </Card>
          {/* `!` (Tailwind v4 suffix) is required: the Card's own bg-white /
              dark:bg-zinc-900 and border-slate-200 / dark:border-zinc-800 are
              emitted later in the stylesheet, so plain bg-red-50/border-red-200
              would lose the cascade and never render the loss warning. */}
          <Card
            className={cn(
              "p-4",
              ytd.totalNetPence < 0 &&
                "border-red-200! bg-red-50! dark:border-red-900! dark:bg-red-950!",
            )}
          >
            <p className="text-xs font-medium text-slate-500 dark:text-zinc-400 uppercase tracking-wider">Net Profit/Loss</p>
            <p className={cn("mt-1 text-2xl font-bold", ytd.totalNetPence >= 0 ? "text-green-700 dark:text-green-400" : "text-red-700 dark:text-red-400")}>
              {ytd.totalNetPence >= 0 ? <TrendingUp className="inline size-5 mr-1" aria-hidden /> : <TrendingDown className="inline size-5 mr-1" aria-hidden />}
              {formatPenceAsGBP(ytd.totalNetPence)}
            </p>
          </Card>
        </div>
      )}

      {/* ---- Selected quarter detail ---- */}
      {selectedQuarter && (
        <Card>
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">
              {QUARTER_LABELS[selectedQuarter.quarter - 1]} Detail
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="ghost"
                icon={<Eye className="size-4" />}
                onClick={() => handleExportQuarter(selectedQuarter.quarter, selectedQuarter.taxYear)}
              >
                Preview
              </Button>
              <Button
                icon={<Download className="size-4" />}
                onClick={() => handleExportQuarter(selectedQuarter.quarter, selectedQuarter.taxYear)}
              >
                Export
              </Button>
            </div>
          </div>
          <div className="p-4 space-y-4">
            {/* Quarter meta */}
            <div className="flex flex-wrap items-center gap-3 text-sm text-slate-500 dark:text-zinc-400">
              <span>
                {new Date(selectedQuarter.startDate).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} –{" "}
                {new Date(selectedQuarter.endDate).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
              </span>
              <span>·</span>
              <span>Deadline: {new Date(selectedQuarter.deadline).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>
              <span>·</span>
              <span>{selectedQuarter.invoiceCount} invoice{selectedQuarter.invoiceCount !== 1 ? "s" : ""}</span>
              <span>·</span>
              <span>{selectedQuarter.expenseCount} expense{selectedQuarter.expenseCount !== 1 ? "s" : ""}</span>
            </div>

            {/* Financial summary */}
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-zinc-800">
                <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Income</p>
                <p className="mt-0.5 text-lg font-semibold text-slate-900 dark:text-zinc-100">{formatPenceAsGBP(selectedQuarter.incomePence)}</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-zinc-800">
                <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Expenses</p>
                <p className="mt-0.5 text-lg font-semibold text-slate-900 dark:text-zinc-100">{formatPenceAsGBP(selectedQuarter.totalExpensesPence)}</p>
              </div>
              <div className={cn("rounded-lg p-3 dark:bg-zinc-800", selectedQuarter.netPence >= 0 ? "bg-green-50" : "bg-red-50")}>
                <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Net</p>
                <p className={cn("mt-0.5 text-lg font-semibold", selectedQuarter.netPence >= 0 ? "text-green-700 dark:text-green-400" : "text-red-700 dark:text-red-400")}>
                  {formatPenceAsGBP(selectedQuarter.netPence)}
                </p>
              </div>
            </div>

            {/* Expense breakdown by HMRC category */}
            {selectedQuarter.expenseCategories.length > 0 && (
              <div>
                <h3 className="text-xs font-medium text-slate-500 dark:text-zinc-400 uppercase tracking-wider mb-2">Expense Breakdown</h3>
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {selectedQuarter.expenseCategories.map((cat) => (
                    <div key={cat.hmrcCategoryId} className="flex items-center justify-between px-3 py-2">
                      <span className="text-sm text-slate-700 dark:text-zinc-300">{cat.hmrcCategoryName}</span>
                      <span className="text-sm font-medium text-slate-900 dark:text-zinc-100">{formatPenceAsGBP(cat.amountPence)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Manual period push — the one button that sends this quarter to Xero / QuickBooks */}
            <div className="border-t border-slate-100 pt-4">
              <p className="mb-2 text-xs text-text-muted">
                Send this quarter&apos;s invoices, payments, bills and expenses to Xero or QuickBooks in one batch — then file it there.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <XeroPeriodPush
                  scope="QUARTER"
                  taxYear={selectedQuarter.taxYear}
                  quarter={selectedQuarter.quarter}
                />
                <QboPeriodPush
                  scope="QUARTER"
                  taxYear={selectedQuarter.taxYear}
                  quarter={selectedQuarter.quarter}
                />
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* ---- Download history ---- */}
      {downloads.length > 0 && (
        <Card>
          <div className="px-4 py-3 border-b border-slate-100">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Recent Downloads</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {downloads.slice(0, 10).map((dl) => (
              <div key={dl.id} className="flex items-center justify-between px-4 py-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <FileText className="size-4 shrink-0 text-slate-500 dark:text-zinc-400" aria-hidden />
                  <div className="min-w-0">
                    <p className="truncate text-sm text-slate-700 dark:text-zinc-300">{dl.label}</p>
                    <p className="text-xs text-slate-500 dark:text-zinc-400">
                      {dl.format === "flonancial" ? "flonancial" : "Generic"} CSV
                      {dl.quarter ? ` · ${QUARTER_LABELS[dl.quarter - 1]}` : " · YTD"}
                    </p>
                  </div>
                </div>
                <time className="shrink-0 text-xs text-slate-500 dark:text-zinc-400" dateTime={new Date(dl.timestamp).toISOString()}>
                  {new Date(dl.timestamp).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                </time>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* ---- Export preview modal ---- */}
      {showExportModal && exportTarget && (
        <ExportPreviewModal
          taxYear={exportTarget.taxYear}
          quarter={exportType === "quarter" ? exportTarget.quarter : undefined}
          mode={exportType}
          onConfirm={handleExportConfirm}
          onClose={() => { setShowExportModal(false); setExportTarget(null); }}
        />
      )}
    </div>
  );
}
