"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Upload, FileSpreadsheet, CheckCircle, XCircle, ArrowRight, Search, X } from "lucide-react";
import { PageHeader, Card, EmptyState, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { clientApi, errorMessage } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/cn";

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
  createdAt: string;
}

interface ImportDetail extends BankImport {
  transactions: BankTransaction[];
}

interface SuggestionInvoice {
  id: string;
  invoiceNumber: string;
  title: string;
  grandTotalPence: number;
  clientName: string | null;
}

interface SuggestionExpense {
  id: string;
  description: string;
  amountPence: number;
  date: string;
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
  IGNORED: { label: "Ignored", icon: XCircle, color: "text-slate-500 bg-slate-50 border-slate-200" },
};

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function BankImportPage() {
  const [imports, setImports] = useState<BankImport[]>([]);
  const [selectedImport, setSelectedImport] = useState<ImportDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>("UNMATCHED");
  const [matchModal, setMatchModal] = useState<BankTransaction | null>(null);
  const [suggesting, setSuggesting] = useState<SuggestResult | null>(null);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [bulkMatching, setBulkMatching] = useState(false);
  const [unmatching, setUnmatching] = useState<string | null>(null);
  const [matching, setMatching] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);

  const loadImports = useCallback(async () => {
    try {
      const res = await clientApi<{ imports: BankImport[] }>("/api/bank-imports");
      if (!mountedRef.current) return;
      setImports(res.imports);
      setError(null);
    } catch (e) {
      if (mountedRef.current) setError(errorMessage(e, "Failed to load bank imports"));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  const loadImportDetail = useCallback(async (importId: string) => {
    try {
      const res = await clientApi<ImportDetail>(`/api/bank-imports/${importId}`);
      if (!mountedRef.current) return;
      setSelectedImport(res);
    } catch (e) {
      if (mountedRef.current) setError(errorMessage(e, "Failed to load import details"));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const res = await clientApi<{ imports: BankImport[] }>("/api/bank-imports");
        if (cancelled) return;
        setImports(res.imports);
        setError(null);
      } catch (e) {
        if (!cancelled) setError(errorMessage(e, "Failed to load bank imports"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void init();
    const onPageshow = () => void loadImports();
    window.addEventListener("pageshow", onPageshow);
    return () => {
      cancelled = true;
      window.removeEventListener("pageshow", onPageshow);
    };
  }, [loadImports]);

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
      const result = await clientApi<BankImport>("/api/bank-imports", { method: "POST", body: form });
      setImports((prev) => [result, ...prev]);
      // Auto-select the new import
      await loadImportDetail(result.id);
    } catch (e) {
      if (mountedRef.current) setError(errorMessage(e, "Upload failed"));
    } finally {
      if (mountedRef.current) setUploading(false);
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

  async function handleMatchToInvoice(txId: string, invoiceId: string) {
    setMatching(txId);
    try {
      const updated = await clientApi<BankTransaction>(`/api/bank-transactions/${txId}/match`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoiceId }),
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
      setImports((prev) =>
        prev.map((imp) =>
          imp.id === updated.bankImportId
            ? { ...imp, matchedCount: imp.matchedCount + 1 }
            : imp,
        ),
      );
      setMatchModal(null);
    } catch (e) {
      setError(errorMessage(e, "Match failed"));
    } finally {
      setMatching(null);
    }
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
      setImports((prev) =>
        prev.map((imp) =>
          imp.id === updated.bankImportId
            ? { ...imp, matchedCount: Math.max(0, imp.matchedCount - 1) }
            : imp,
        ),
      );
    } catch (e) {
      setError(errorMessage(e, "Unmatch failed"));
    } finally {
      setUnmatching(null);
    }
  }

  async function handleBulkMatch() {
    setBulkMatching(true);
    try {
      const result = await clientApi<{ matched: number; skipped: number }>("/api/bank-transactions/bulk-match", {
        method: "POST",
      });
      setError(null);
      // Reload to reflect changes
      if (selectedImport) await loadImportDetail(selectedImport.id);
      await loadImports();
      alert(`Bulk match complete: ${result.matched} matched, ${result.skipped} skipped`);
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
    return tx.status === statusFilter;
  }) ?? [];

  const unmatchedCount = selectedImport?.transactions.filter((t) => t.status === "UNMATCHED").length ?? 0;

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  if (loading) {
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
          <div className="flex gap-2">
            {unmatchedCount > 0 && (
              <Button variant="secondary" size="sm" loading={bulkMatching} onClick={() => void handleBulkMatch()}>
                Auto-match all
              </Button>
            )}
            <Button
              size="sm"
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
            className="flex items-center gap-1 text-sm font-medium text-primary-700 hover:text-primary-800"
          >
            ← Back to all imports
          </button>

          {/* Import header */}
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">{selectedImport.originalFilename}</h2>
                <p className="text-xs text-slate-500">
                  {selectedImport.transactionCount} transactions · {selectedImport.matchedCount} matched · {formatDate(selectedImport.createdAt)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {unmatchedCount > 0 && (
                  <Button variant="secondary" size="sm" loading={bulkMatching} onClick={() => void handleBulkMatch()}>
                    Auto-match
                  </Button>
                )}
              </div>
            </div>
          </Card>

          {/* Status filter */}
          <div className="flex gap-2">
            {["UNMATCHED", "MATCHED", "IGNORED", "ALL"].map((s) => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={cn(
                  "flex h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-medium transition-colors",
                  statusFilter === s
                    ? "bg-primary-50 text-primary-800 ring-1 ring-primary-200"
                    : "bg-white text-slate-600 hover:bg-slate-50 border border-slate-200",
                )}
              >
                {s === "ALL" ? "All" : STATUS_CONFIG[s]?.label ?? s}
                <span className="ml-1 rounded-full bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500">
                  {s === "ALL"
                    ? selectedImport.transactions.length
                    : selectedImport.transactions.filter((t) => t.status === s).length}
                </span>
              </button>
            ))}
          </div>

          {/* Transaction list */}
          {filteredTransactions.length === 0 ? (
            <EmptyState
              icon={<CheckCircle className="size-8" />}
              title={`No ${statusFilter === "ALL" ? "" : statusFilter.toLowerCase()} transactions`}
              description="All transactions in this import have been processed."
            />
          ) : (
            <Card className="divide-y divide-slate-100 overflow-hidden">
              {filteredTransactions.map((tx) => (
                <TransactionRow
                  key={tx.id}
                  tx={tx}
                  matching={matching === tx.id}
                  unmatching={unmatching === tx.id}
                  onSuggest={() => void handleSuggest(tx)}
                  onUnmatch={() => void handleUnmatch(tx.id)}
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
                    <p className="truncate text-sm font-medium text-slate-900">{imp.originalFilename}</p>
                    <p className="text-xs text-slate-500">
                      {imp.transactionCount} transactions · {imp.matchedCount} matched · {formatDate(imp.createdAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {imp.matchedCount < imp.transactionCount && imp.transactionCount > 0 && (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 border border-amber-200">
                        {imp.transactionCount - imp.matchedCount} unmatched
                      </span>
                    )}
                    <ArrowRight className="size-4 text-slate-400" aria-hidden />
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
          tx={matchModal}
          suggestions={suggesting}
          loading={suggestLoading}
          matching={matching}
          onClose={() => { setMatchModal(null); setSuggesting(null); }}
          onMatchInvoice={(invoiceId) => void handleMatchToInvoice(matchModal.id, invoiceId)}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Transaction row
// ---------------------------------------------------------------------------

function TransactionRow({
  tx,
  matching,
  unmatching,
  onSuggest,
  onUnmatch,
}: {
  tx: BankTransaction;
  matching: boolean;
  unmatching: boolean;
  onSuggest: () => void;
  onUnmatch: () => void;
}) {
  const statusInfo = STATUS_CONFIG[tx.status] ?? STATUS_CONFIG.UNMATCHED;
  const StatusIcon = statusInfo.icon;
  const isCredit = tx.amountPence > 0;

  return (
    <div className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-slate-50">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-medium text-slate-900">{tx.description}</p>
          {tx.reference && (
            <span className="hidden truncate text-xs text-slate-400 sm:inline">Ref: {tx.reference}</span>
          )}
        </div>
        <p className="text-xs text-slate-500">{formatDate(tx.date)}</p>
      </div>

      <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium", statusInfo.color)}>
        <StatusIcon className="inline size-3 mr-0.5" aria-hidden />
        {statusInfo.label}
      </span>

      <span className={cn("shrink-0 text-sm font-semibold", isCredit ? "text-emerald-700" : "text-red-700")}>
        {isCredit ? "+" : ""}{formatPenceAsGBP(tx.amountPence)}
      </span>

      <div className="flex shrink-0 gap-1">
        {tx.status === "UNMATCHED" && isCredit && (
          <Button variant="secondary" size="sm" onClick={onSuggest} loading={matching}>
            Match
          </Button>
        )}
        {tx.status === "MATCHED" && (
          <Button variant="secondary" size="sm" onClick={onUnmatch} loading={unmatching} className="text-red-600 hover:text-red-700">
            Unmatch
          </Button>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Match modal
// ---------------------------------------------------------------------------

function MatchModal({
  tx,
  suggestions,
  loading,
  matching,
  onClose,
  onMatchInvoice,
}: {
  tx: BankTransaction;
  suggestions: SuggestResult | null;
  loading: boolean;
  matching: string | null;
  onClose: () => void;
  onMatchInvoice: (invoiceId: string) => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Match transaction">
      <div className="w-full max-w-lg rounded-xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Match Transaction</h3>
            <p className="text-sm text-slate-500">{tx.description} · {formatPenceAsGBP(tx.amountPence)}</p>
          </div>
          <button onClick={onClose} className="flex size-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="Close">
            <X className="size-5" aria-hidden />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto px-5 py-4">
          {loading ? (
            <div className="flex justify-center py-8"><Spinner /></div>
          ) : suggestions && suggestions.invoices.length > 0 ? (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Matching invoices</p>
              <ul className="mt-2 divide-y divide-slate-100">
                {suggestions.invoices.map((inv) => (
                  <li key={inv.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">{inv.invoiceNumber} — {inv.title}</p>
                      <p className="text-xs text-slate-500">
                        {inv.clientName ?? "No client"} · {formatPenceAsGBP(inv.grandTotalPence)}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      loading={matching === tx.id}
                      onClick={() => onMatchInvoice(inv.id)}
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
              title="No matching invoices found"
              description="No invoices match this transaction's amount within tolerance."
            />
          )}
        </div>
      </div>
    </div>
  );
}
