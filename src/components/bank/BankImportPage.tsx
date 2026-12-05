"use client";

import { useCallback, useRef, useState } from "react";
import { Upload, FileSpreadsheet, CheckCircle, XCircle, ArrowRight, Search, X, Wallet } from "lucide-react";
import { PageHeader, Card, EmptyState, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { clientApi, errorMessage } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { useRefreshOnFocus } from "@/components/ui/useRefreshOnFocus";
import { useToast } from "@/lib/use-toast";
import { WRITE_OFF_TOLERANCE_PENCE } from "@/lib/bank-match-score";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface BankImport {
  id: string;
  originalFilename: string;
  transactionCount: number;
  matchedCount: number;
  createdAt: string;
}

interface BankTransaction {
  id: string;
  bankImportId: string;
  date: string;
  description: string;
  amountPence: number;
  reference: string | null;
  status: string;
  matchedExpenseId: string | null;
  matchedInvoiceId: string | null;
  matchedAt: string | null;
  matchedVia: string | null;
  createdAt: string;
  balanceAfterPence?: number | null;
}

interface ImportSummary {
  totalInPence: number;
  totalOutPence: number;
  netPence: number;
  unmatchedCount: number;
  aging: { d0_7: number; d8_30: number; d31_60: number; d60_plus: number };
  tieOut: {
    hasBalances: boolean;
    openingBalancePence: number | null;
    closingBalancePence: number | null;
    deltaPence: number | null;
  };
}

interface ImportDetail extends BankImport {
  transactions: BankTransaction[];
  summary?: ImportSummary;
}

interface SuggestionInvoice {
  id: string;
  invoiceNumber: string;
  title: string;
  grandTotalPence: number;
  clientName: string | null;
  outstandingPence: number;
  confidence: "GREEN" | "BLUE" | null;
  score: number;
  reasons: Array<{ code: string; label: string }>;
}

interface SuggestionExpense {
  id: string;
  description: string;
  amountPence: number;
  date: string;
  confidence: "GREEN" | "BLUE" | null;
  score: number;
  reasons: Array<{ code: string; label: string }>;
}

interface SuggestResult {
  invoices: SuggestionInvoice[];
  expenses: SuggestionExpense[];
}

// ---------------------------------------------------------------------------
// Status config
// ---------------------------------------------------------------------------

const STATUS_CONFIG: Record<string, { label: string; icon: typeof CheckCircle; color: string }> = {
  UNMATCHED: { label: "Unmatched", icon: Search, color: "text-amber-700 bg-amber-50 border-amber-200" },
  MATCHED: { label: "Matched", icon: CheckCircle, color: "text-emerald-700 bg-emerald-50 border-emerald-200" },
  ON_ACCOUNT: { label: "On account", icon: Wallet, color: "text-cyan-700 bg-cyan-50 border-cyan-200" },
  IGNORED: { label: "Ignored", icon: XCircle, color: "text-text-muted bg-slate-50 dark:bg-zinc-900/50 border-slate-200 dark:border-zinc-800" },
};

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function BankImportPage() {
  const toast = useToast();
  const [selectedImport, setSelectedImport] = useState<ImportDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>("UNMATCHED");
  const [matchModal, setMatchModal] = useState<BankTransaction | null>(null);
  const [suggesting, setSuggesting] = useState<SuggestResult | null>(null);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [bulkMatching, setBulkMatching] = useState(false);
  const [unmatching, setUnmatching] = useState<string | null>(null);
  const [matching, setMatching] = useState<string | null>(null);
  const [statusAction, setStatusAction] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data, loading, refetch } = useAsyncData<{ imports: BankImport[] }>(
    (signal) => clientApi<{ imports: BankImport[] }>("/api/bank-imports", { signal }),
    [],
  );
  useRefreshOnFocus(refetch);

  const imports = data?.imports ?? [];

  const loadImportDetail = useCallback(async (importId: string) => {
    try {
      const res = await clientApi<ImportDetail>(`/api/bank-imports/${importId}`);
      setSelectedImport(res);
    } catch (e) {
      setError(errorMessage(e, "Failed to load import details"));
    }
  }, []);

  async function handleUpload(file: File) {
    if (!file.name.endsWith(".csv") && file.type !== "text/csv") {
      setError("File must be a CSV");
      return;
    }

    setUploading(true);
    setError(null);

    try {
      const form = new FormData();
      form.append("file", file);
      const result = await clientApi<BankImport & { duplicateCount?: number; autoMatched?: number }>("/api/bank-imports", { method: "POST", body: form });
      const duplicates = result.duplicateCount ?? 0;
      const autoMatched = result.autoMatched ?? 0;
      const base = duplicates > 0
        ? `Imported ${result.transactionCount} new, skipped ${duplicates} duplicate${duplicates === 1 ? "" : "s"}`
        : `Imported ${result.transactionCount} transactions`;
      if (autoMatched > 0) {
        toast.success(`${base} · ${autoMatched} matched automatically`);
      } else {
        toast.success(base);
      }
      // Auto-select the new import
      await loadImportDetail(result.id);
      await refetch();
    } catch (e) {
      setError(errorMessage(e, "Upload failed"));
    } finally {
      setUploading(false);
    }
  }

  async function handleSuggest(tx: BankTransaction) {
    setMatchModal(tx);
    setSuggestLoading(true);
    setSuggesting(null);
    try {
      const res = await clientApi<SuggestResult>(`/api/bank-transactions/${tx.id}/suggest`);
      setSuggesting(res);
    } catch {
      setSuggesting({ invoices: [], expenses: [] });
    } finally {
      setSuggestLoading(false);
    }
  }

  async function postMatch(txId: string, body: Record<string, unknown>) {
    setMatching(txId);
    try {
      const updated = await clientApi<BankTransaction>(`/api/bank-transactions/${txId}/match`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      // Update in-place
      setSelectedImport((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          matchedCount: prev.matchedCount + 1,
          transactions: prev.transactions.map((t) => (t.id === txId ? updated : t)),
        };
      });
      await refetch();
      setMatchModal(null);
    } catch (e) {
      setError(errorMessage(e, "Match failed"));
    } finally {
      setMatching(null);
    }
  }

  async function handleMatchToInvoice(txId: string, invoiceId: string, writeOffRemainder = false) {
    await postMatch(txId, { invoiceId, writeOffRemainder });
  }

  async function handleMatchToExpense(txId: string, expenseId: string) {
    await postMatch(txId, { expenseId });
  }

  async function handleUnmatch(txId: string) {
    setUnmatching(txId);
    try {
      const updated = await clientApi<BankTransaction>(`/api/bank-transactions/${txId}/unmatch`, {
        method: "POST",
      });
      setSelectedImport((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          matchedCount: Math.max(0, prev.matchedCount - 1),
          transactions: prev.transactions.map((t) => (t.id === txId ? updated : t)),
        };
      });
      await refetch();
    } catch (e) {
      setError(errorMessage(e, "Unmatch failed"));
    } finally {
      setUnmatching(null);
    }
  }

  async function postStatusAction(txId: string, action: "ignore" | "restore" | "on-account"): Promise<boolean> {
    setStatusAction(`${txId}:${action}`);
    try {
      const updated = await clientApi<BankTransaction>(`/api/bank-transactions/${txId}/${action}`, {
        method: "POST",
      });
      setSelectedImport((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          transactions: prev.transactions.map((t) => (t.id === txId ? updated : t)),
        };
      });
      await refetch();
      return true;
    } catch (e) {
      const labels: Record<string, string> = {
        ignore: "Ignore failed",
        restore: "Restore failed",
        "on-account": "On-account failed",
      };
      setError(errorMessage(e, labels[action]));
      return false;
    } finally {
      setStatusAction(null);
    }
  }

  async function handleBulkMatch() {
    setBulkMatching(true);
    try {
      const result = await clientApi<{ matched: number; suggested: number; skipped: number }>(
        "/api/bank-transactions/bulk-match",
        { method: "POST" },
      );
      setError(null);
      // Reload to reflect changes
      if (selectedImport) await loadImportDetail(selectedImport.id);
      await refetch();
      toast.success(
        `Accepted ${result.matched} green match${result.matched === 1 ? "" : "es"}, ${result.suggested} left for review, ${result.skipped} skipped`,
      );
    } catch (e) {
      setError(errorMessage(e, "Bulk match failed"));
    } finally {
      setBulkMatching(false);
    }
  }

  // ---------------------------------------------------------------------------
  // Filtered transactions
  // ---------------------------------------------------------------------------

  const filteredTransactions = selectedImport?.transactions.filter((tx) => {
    if (statusFilter === "ALL") return true;
    if (statusFilter === "AUTO") return tx.matchedVia === "AUTO_REF";
    return tx.status === statusFilter;
  }) ?? [];

  const unmatchedCount = selectedImport?.transactions.filter((t) => t.status === "UNMATCHED").length ?? 0;

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  // Same as ReceiptsPage: a focus-triggered refetch must not unmount the CSV
  // input while the OS dialog is closing, or the `change` event is lost.
  if (loading && !data) {
    return (
      <div>
        <PageHeader title="Bank Imports" description="Import CSV bank statements and match transactions to invoices." icon={<FileSpreadsheet className="size-5" aria-hidden />} />
        <div className="mt-6 flex justify-center py-16"><Spinner /></div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Bank Imports"
        description="Import CSV bank statements and match transactions to invoices."
        icon={<FileSpreadsheet className="size-5" aria-hidden />}
        actions={
          <div className="flex flex-wrap gap-2">
            {unmatchedCount > 0 && (
              <Button variant="secondary" loading={bulkMatching} onClick={() => void handleBulkMatch()}>
                Accept green matches
              </Button>
            )}
            <Button
              onClick={() => fileInputRef.current?.click()}
              loading={uploading}
              loadingLabel="Importing…"
              icon={<Upload className="size-4" aria-hidden />}
            >
              Import CSV
            </Button>
          </div>
        }
      />

      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleUpload(f);
          e.target.value = "";
        }}
      />

      {error && (
        <div className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
          {error}
          <button onClick={() => setError(null)} className="ml-2 font-medium text-red-800 hover:underline">Dismiss</button>
        </div>
      )}

      {imports.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            icon={<FileSpreadsheet className="size-8" />}
            title="No bank imports yet"
            description="Import a CSV bank statement to start reconciling transactions with your invoices."
            action={
              <Button onClick={() => fileInputRef.current?.click()} icon={<Upload className="size-4" aria-hidden />}>
                Import CSV
              </Button>
            }
          />
        </div>
      ) : selectedImport ? (
        <div className="mt-6 space-y-4">
          {/* Back button */}
          <button
            onClick={() => setSelectedImport(null)}
            className="flex items-center gap-1 text-sm font-medium text-primary-700 dark:text-primary-400 hover:text-primary-800 dark:hover:text-primary-400"
          >
            ← Back to all imports
          </button>

          {/* Import header */}
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">{selectedImport.originalFilename}</h2>
                <p className="text-xs text-text-muted">
                  {selectedImport.transactionCount} transactions · {selectedImport.matchedCount} matched · {formatDate(selectedImport.createdAt)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {unmatchedCount > 0 && (
                  <Button variant="secondary" size="sm" loading={bulkMatching} onClick={() => void handleBulkMatch()}>
                    Accept green
                  </Button>
                )}
              </div>
            </div>

            {selectedImport.summary && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 dark:border-zinc-800 pt-3">
                <SummaryChip label="In" value={formatPenceAsGBP(selectedImport.summary.totalInPence)} />
                <SummaryChip label="Out" value={formatPenceAsGBP(selectedImport.summary.totalOutPence)} />
                <SummaryChip label="Net" value={formatPenceAsGBP(selectedImport.summary.netPence)} className="border-slate-300 dark:border-zinc-700" />
                {selectedImport.summary.tieOut.hasBalances && (
                  selectedImport.summary.tieOut.deltaPence === 0 ? (
                    <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                      ✓ Balanced · {formatPenceAsGBP(selectedImport.summary.tieOut.closingBalancePence ?? 0)} closing
                    </span>
                  ) : (
                    <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">
                      Out by {formatPenceAsGBP(Math.abs(selectedImport.summary.tieOut.deltaPence ?? 0))}
                    </span>
                  )
                )}
                {selectedImport.summary.aging.d0_7 > 0 && (
                  <SummaryChip label="≤7d" value={String(selectedImport.summary.aging.d0_7)} className="border-amber-200 bg-amber-50 text-amber-700" />
                )}
                {selectedImport.summary.aging.d8_30 > 0 && (
                  <SummaryChip label="8-30d" value={String(selectedImport.summary.aging.d8_30)} className="border-amber-200 bg-amber-50 text-amber-700" />
                )}
                {selectedImport.summary.aging.d31_60 > 0 && (
                  <SummaryChip label="31-60d" value={String(selectedImport.summary.aging.d31_60)} className="border-orange-200 bg-orange-50 text-orange-700" />
                )}
                {selectedImport.summary.aging.d60_plus > 0 && (
                  <SummaryChip label="60d+" value={String(selectedImport.summary.aging.d60_plus)} className="border-red-200 bg-red-50 text-red-700" />
                )}
              </div>
            )}
          </Card>

          {/* Status filter */}
          <div className="flex flex-wrap gap-2">
            {["UNMATCHED", "MATCHED", "ON_ACCOUNT", "IGNORED", "ALL"].map((s) => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={cn(
                  "flex h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-medium transition-colors",
                  statusFilter === s
                    ? "bg-primary-50 text-primary-800 dark:text-primary-300 ring-1 ring-primary-200"
                    : "bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-400 hover:bg-slate-50 dark:hover:bg-zinc-800 border border-slate-200 dark:border-zinc-800",
                )}
              >
                {s === "ALL" ? "All" : STATUS_CONFIG[s]?.label ?? s}
                <span className="ml-1 rounded-full bg-slate-100 dark:bg-zinc-800 px-1.5 py-0.5 text-xs text-text-muted">
                  {s === "ALL"
                    ? selectedImport.transactions.length
                    : selectedImport.transactions.filter((t) => t.status === s).length}
                </span>
              </button>
            ))}
            {/* Phase B provenance filter — only shown when the import has auto-matched rows */}
            {selectedImport.transactions.some((t) => t.matchedVia === "AUTO_REF") && (
              <button
                onClick={() => setStatusFilter("AUTO")}
                className={cn(
                  "flex h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-medium transition-colors",
                  statusFilter === "AUTO"
                    ? "bg-violet-50 text-violet-800 ring-1 ring-violet-200"
                    : "bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-400 hover:bg-slate-50 dark:hover:bg-zinc-800 border border-slate-200 dark:border-zinc-800",
                )}
              >
                Auto
                <span className="ml-1 rounded-full bg-slate-100 dark:bg-zinc-800 px-1.5 py-0.5 text-xs text-text-muted">
                  {selectedImport.transactions.filter((t) => t.matchedVia === "AUTO_REF").length}
                </span>
              </button>
            )}
          </div>

          {/* Transaction list */}
          {filteredTransactions.length === 0 ? (
            <EmptyState
              icon={<CheckCircle className="size-8" />}
              title={
                statusFilter === "ALL"
                  ? "No transactions"
                  : statusFilter === "AUTO"
                    ? "No auto-matched transactions"
                    : `No ${statusFilter.toLowerCase()} transactions`
              }
              description="All transactions in this import have been processed."
            />
          ) : (
            <Card className="divide-y divide-slate-100 dark:divide-zinc-800 overflow-hidden">
              {filteredTransactions.map((tx) => (
                <TransactionRow
                  key={tx.id}
                  tx={tx}
                  matching={matching === tx.id}
                  unmatching={unmatching === tx.id}
                  ignoring={statusAction === `${tx.id}:ignore`}
                  restoring={statusAction === `${tx.id}:restore`}
                  onSuggest={() => void handleSuggest(tx)}
                  onUnmatch={() => void handleUnmatch(tx.id)}
                  onIgnore={() => void postStatusAction(tx.id, "ignore")}
                  onRestore={() => void postStatusAction(tx.id, "restore")}
                />
              ))}
            </Card>
          )}
        </div>
      ) : (
        /* Import list */
        <div className="mt-6 space-y-3">
          {imports.map((imp) => (
            <button
              key={imp.id}
              onClick={() => void loadImportDetail(imp.id)}
              className="w-full text-left"
            >
              <Card className="p-4 transition-all hover:border-primary-200 hover:shadow-md">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-zinc-100">{imp.originalFilename}</p>
                    <p className="text-xs text-text-muted">
                      {imp.transactionCount} transactions · {imp.matchedCount} matched · {formatDate(imp.createdAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {imp.matchedCount < imp.transactionCount && imp.transactionCount > 0 && (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 border border-amber-200">
                        {imp.transactionCount - imp.matchedCount} unmatched
                      </span>
                    )}
                    <ArrowRight className="size-4 text-text-muted" aria-hidden />
                  </div>
                </div>
              </Card>
            </button>
          ))}
        </div>
      )}

      {/* Match modal */}
      {matchModal && (
        <MatchModal
          key={matchModal.id}
          tx={matchModal}
          suggestions={suggesting}
          loading={suggestLoading}
          matching={matching}
          onClose={() => { setMatchModal(null); setSuggesting(null); }}
          onMatchInvoice={(invoiceId, writeOffRemainder) => void handleMatchToInvoice(matchModal.id, invoiceId, writeOffRemainder)}
          onMatchExpense={(expenseId) => void handleMatchToExpense(matchModal.id, expenseId)}
          parking={statusAction === `${matchModal.id}:on-account`}
          onParkOnAccount={() => {
            void postStatusAction(matchModal.id, "on-account").then((ok) => {
              if (ok) { setMatchModal(null); setSuggesting(null); }
            });
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Summary chip
// ---------------------------------------------------------------------------

function SummaryChip({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <span
      className={cn(
        "rounded-full border px-2 py-0.5 text-xs font-medium",
        className ?? "border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-400",
      )}
    >
      {label} <span className="font-semibold text-slate-900 dark:text-zinc-100">{value}</span>
    </span>
  );
}

// ---------------------------------------------------------------------------
// Transaction row
// ---------------------------------------------------------------------------

function TransactionRow({
  tx,
  matching,
  unmatching,
  ignoring,
  restoring,
  onSuggest,
  onUnmatch,
  onIgnore,
  onRestore,
}: {
  tx: BankTransaction;
  matching: boolean;
  unmatching: boolean;
  ignoring: boolean;
  restoring: boolean;
  onSuggest: () => void;
  onUnmatch: () => void;
  onIgnore: () => void;
  onRestore: () => void;
}) {
  const statusInfo = STATUS_CONFIG[tx.status] ?? STATUS_CONFIG.UNMATCHED;
  const StatusIcon = statusInfo.icon;
  const isCredit = tx.amountPence > 0;
  // Sampled once at mount: Date.now in render (directly) breaks react-hooks/purity.
  const [nowMs] = useState(() => Date.now());
  const ageDays = nowMs && tx.status === "UNMATCHED"
    ? Math.max(0, Math.floor((nowMs - new Date(tx.date).getTime()) / 86_400_000))
    : 0;

  return (
    <div className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-slate-50 dark:hover:bg-zinc-800">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-medium text-slate-900 dark:text-zinc-100">{tx.description}</p>
          {tx.reference && (
            <span className="hidden truncate text-xs text-text-muted sm:inline">Ref: {tx.reference}</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <p className="text-xs text-text-muted">{formatDate(tx.date)}</p>
          {ageDays >= 7 && (
            <span className="rounded-full border border-amber-200 bg-amber-50 px-1.5 text-[10px] font-medium text-amber-700">
              {ageDays}d old
            </span>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {tx.status === "MATCHED" && tx.matchedVia === "AUTO_REF" && (
          <span
            className="shrink-0 rounded-full border border-violet-200 bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-violet-700"
            title="Matched automatically by reference — undo with Unmatch"
          >
            Auto
          </span>
        )}
        <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium", statusInfo.color)}>
          <StatusIcon className="inline size-3 mr-0.5" aria-hidden />
          {statusInfo.label}
        </span>
      </div>

      <span className={cn("shrink-0 text-sm font-semibold", isCredit ? "text-emerald-700 dark:text-emerald-400" : "text-red-700")}>
        {isCredit ? "+" : ""}{formatPenceAsGBP(tx.amountPence)}
      </span>

      <div className="flex shrink-0 gap-1">
        {tx.status === "UNMATCHED" && (
          <>
            <Button variant="secondary" size="sm" onClick={onSuggest} loading={matching}>
              Match
            </Button>
            <Button variant="secondary" size="sm" onClick={onIgnore} loading={ignoring} className="text-slate-500 dark:text-zinc-400 hover:text-slate-700">
              Ignore
            </Button>
          </>
        )}
        {tx.status === "MATCHED" && (
          <Button variant="secondary" size="sm" onClick={onUnmatch} loading={unmatching} className="text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300">
            Unmatch
          </Button>
        )}
        {(tx.status === "IGNORED" || tx.status === "ON_ACCOUNT") && (
          <Button variant="secondary" size="sm" onClick={onRestore} loading={restoring}>
            {tx.status === "ON_ACCOUNT" ? "Release" : "Restore"}
          </Button>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Match modal
// ---------------------------------------------------------------------------

function ConfidenceBadge({ confidence }: { confidence: "GREEN" | "BLUE" | null }) {
  if (!confidence) return null;
  if (confidence === "GREEN") {
    return (
      <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
        High
      </span>
    );
  }
  return (
    <span className="shrink-0 rounded-full border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-blue-700">
      Possible
    </span>
  );
}

function ReasonChips({ reasons }: { reasons: Array<{ code: string; label: string }> }) {
  if (reasons.length === 0) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {reasons.map((r) => (
        <span
          key={r.code}
          className="rounded bg-slate-100 dark:bg-zinc-800 px-1.5 py-0.5 text-[10px] text-slate-600 dark:text-zinc-400"
        >
          {r.label}
        </span>
      ))}
    </div>
  );
}

function MatchModal({
  tx,
  suggestions,
  loading,
  matching,
  onClose,
  onMatchInvoice,
  onMatchExpense,
  parking,
  onParkOnAccount,
}: {
  tx: BankTransaction;
  suggestions: SuggestResult | null;
  loading: boolean;
  matching: string | null;
  onClose: () => void;
  onMatchInvoice: (invoiceId: string, writeOffRemainder: boolean) => void;
  onMatchExpense: (expenseId: string) => void;
  parking: boolean;
  onParkOnAccount: () => void;
}) {
  const isCredit = tx.amountPence > 0;
  const invoices = suggestions?.invoices ?? [];
  const expenses = suggestions?.expenses ?? [];
  const [writeOffFor, setWriteOffFor] = useState<Record<string, boolean>>({});

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Match transaction">
      <div className="w-full max-w-lg rounded-xl bg-white dark:bg-zinc-900 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-zinc-800 px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100">Match Transaction</h3>
            <p className="text-sm text-text-muted">{tx.description} · {formatPenceAsGBP(tx.amountPence)}</p>
          </div>
          <button onClick={onClose} className="flex size-11 items-center justify-center rounded-lg text-text-muted hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-600 dark:hover:text-zinc-400" aria-label="Close">
            <X className="size-5" aria-hidden />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto px-5 py-4">
          {loading ? (
            <div className="flex justify-center py-8"><Spinner /></div>
          ) : isCredit && invoices.length > 0 ? (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Matching invoices</p>
              <ul className="mt-2 divide-y divide-slate-100 dark:divide-zinc-800">
                {invoices.map((inv) => {
                  const residual = inv.outstandingPence - tx.amountPence;
                  const canWriteOff = tx.amountPence > 0 && residual > 0 && residual <= WRITE_OFF_TOLERANCE_PENCE;
                  const writeOff = Boolean(writeOffFor[inv.id]);
                  return (
                    <li key={inv.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-sm font-medium text-slate-900 dark:text-zinc-100">{inv.invoiceNumber} — {inv.title}</p>
                          <ConfidenceBadge confidence={inv.confidence} />
                        </div>
                        <p className="text-xs text-text-muted">
                          {inv.clientName ?? "No client"} · {formatPenceAsGBP(inv.outstandingPence)} due of {formatPenceAsGBP(inv.grandTotalPence)}
                        </p>
                        <ReasonChips reasons={inv.reasons} />
                        {canWriteOff && (
                          <label className="flex min-h-11 cursor-pointer items-center gap-2 py-2 text-xs text-slate-600 dark:text-zinc-400 select-none">
                            <input
                              type="checkbox"
                              checked={writeOff}
                              onChange={(e) => setWriteOffFor((prev) => ({ ...prev, [inv.id]: e.target.checked }))}
                              className="size-4 rounded border-slate-300 dark:border-zinc-700"
                            />
                            Write off {formatPenceAsGBP(residual)} rounding remainder
                          </label>
                        )}
                      </div>
                      <Button
                        size="sm"
                        loading={matching === tx.id}
                        onClick={() => onMatchInvoice(inv.id, canWriteOff && writeOff)}
                      >
                        Match
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : !isCredit && expenses.length > 0 ? (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Matching expenses</p>
              <ul className="mt-2 divide-y divide-slate-100 dark:divide-zinc-800">
                {expenses.map((exp) => (
                  <li key={exp.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-medium text-slate-900 dark:text-zinc-100">{exp.description}</p>
                        <ConfidenceBadge confidence={exp.confidence} />
                      </div>
                      <p className="text-xs text-text-muted">
                        {formatPenceAsGBP(exp.amountPence)} · {formatDate(exp.date)}
                      </p>
                      <ReasonChips reasons={exp.reasons} />
                    </div>
                    <Button
                      size="sm"
                      loading={matching === tx.id}
                      onClick={() => onMatchExpense(exp.id)}
                    >
                      Match
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <EmptyState
              icon={<Search className="size-6" />}
              title={isCredit ? "No matching invoices found" : "No matching expenses found"}
              description={
                isCredit
                  ? "No open invoices match this transaction."
                  : "No expenses match this transaction's amount within tolerance."
              }
            />
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 dark:border-zinc-800 px-5 py-3">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          {isCredit && tx.status === "UNMATCHED" && (
            <Button variant="secondary" size="sm" onClick={onParkOnAccount} loading={parking}>
              Receive on account
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
