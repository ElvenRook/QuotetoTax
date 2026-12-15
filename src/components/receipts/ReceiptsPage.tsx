"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Upload, FileImage, Trash2, CheckCircle, AlertCircle, Clock, Link2, X } from "lucide-react";
import { PageHeader, Card, EmptyState, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { clientApi, errorMessage } from "@/lib/client-api";
import { compressImage, validateReceiptFile } from "@/lib/image-compress";
import { cn } from "@/lib/cn";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { useRefreshOnFocus } from "@/components/ui/useRefreshOnFocus";

interface Receipt {
  id: string;
  expenseId: string | null;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  ocrStatus: string;
  ocrResult: {
    vendorName?: string;
    date?: string;
    totalPence?: number;
    vatPence?: number;
    rawText?: string;
  } | null;
  ocrError: string | null;
  createdAt: string;
}

interface Expense {
  id: string;
  date: string;
  description: string;
  amountPence: number;
}

const OCR_STATUS_CONFIG: Record<string, { label: string; icon: typeof Clock; color: string }> = {
  PENDING: { label: "Pending", icon: Clock, color: "text-amber-700 bg-amber-50 dark:bg-amber-950 dark:text-amber-300" },
  PROCESSING: { label: "Processing", icon: Clock, color: "text-blue-700 bg-blue-50 dark:bg-blue-950 dark:text-blue-300" },
  COMPLETE: { label: "Complete", icon: CheckCircle, color: "text-emerald-700 bg-emerald-50 dark:bg-emerald-950 dark:text-emerald-300" },
  FAILED: { label: "Failed", icon: AlertCircle, color: "text-red-700 bg-red-50 dark:bg-red-950 dark:text-red-300" },
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Receipts page — upload, list, OCR, and match receipts to expenses.
 * GAPROADMAP.md 6.1: ReceiptUpload, ReceiptList, ReceiptMatcher.
 * Mobile-optimized: camera capture, client-side compression, thumbnails.
 */
export function ReceiptsPage() {
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [matchModal, setMatchModal] = useState<Receipt | null>(null);
  const [isDragActive, setIsDragActive] = useState(false);
  const captureInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);

  const { data, error: dataError, loading, refetch } = useAsyncData<{ receipts: Receipt[] }>(
    (signal) => clientApi<{ receipts: Receipt[] }>("/api/receipts", { signal }),
    [],
  );
  useRefreshOnFocus(refetch);

  const receipts = data?.receipts ?? [];

  async function handleMultiUpload(files: FileList | File[]) {
    const fileArray = Array.from(files);
    if (fileArray.length === 0) return;

    setUploading(true);
    setError(null);

    // Keep the per-file reason, not just a count: "All uploads failed" with no
    // cause is undiagnosable — a rejected HEIC, a 413 and an offline blip all
    // looked identical.
    const failures: string[] = [];
    for (const file of fileArray) {
      const validationError = validateReceiptFile(file);
      if (validationError) {
        failures.push(`${file.name}: ${validationError}`);
        continue;
      }
      try {
        const processed = await compressImage(file);
        const form = new FormData();
        form.append("receipt", processed);
        await clientApi<{ receipt: Receipt }>("/api/receipts", {
          method: "POST",
          body: form,
        });
      } catch (e) {
        failures.push(`${file.name}: ${errorMessage(e, "Upload failed")}`);
      }
    }

    if (failures.length > 0) {
      // Cap the list so a 20-file drag doesn't render an unreadable alert.
      const shown = failures.slice(0, 3).join("  ·  ");
      const extra = failures.length > 3 ? ` (+${failures.length - 3} more)` : "";
      setError(
        failures.length === fileArray.length
          ? `Upload failed — ${shown}${extra}`
          : `${failures.length} of ${fileArray.length} uploads failed — ${shown}${extra}`,
      );
    }

    await refetch();
    if (mountedRef.current) setUploading(false);
  }

  function handleCaptureChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (files && files.length > 0) {
      void handleMultiUpload(files);
    }
    e.target.value = "";
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (files && files.length > 0) {
      void handleMultiUpload(files);
    }
    e.target.value = "";
  }

  async function handleProcessOcr(id: string) {
    setProcessingId(id);
    setError(null);
    try {
      await clientApi<{ receipt: Receipt }>(`/api/receipts/${id}/process`, { method: "POST" });
      await refetch();
    } catch (e) {
      if (mountedRef.current) setError(errorMessage(e, "OCR processing failed"));
    } finally {
      if (mountedRef.current) setProcessingId(null);
    }
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    setError(null);
    try {
      await clientApi<{ deleted: boolean }>(`/api/receipts/${id}`, { method: "DELETE" });
      await refetch();
    } catch (e) {
      if (mountedRef.current) setError(errorMessage(e, "Delete failed"));
    } finally {
      if (mountedRef.current) setDeletingId(null);
    }
  }

  function handleDragOver(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(true);
  }

  function handleDragLeave(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);
    if (e.dataTransfer.files.length > 0) {
      void handleMultiUpload(e.dataTransfer.files);
    }
  }

  const displayError = error || dataError;

  // Only the very first load may blank the page. `useAsyncData` flips `loading`
  // on every refetch, and the `focus` handler refetches — closing the OS file
  // dialog fires `focus` before some engines dispatch `change`. Swapping the
  // tree for a spinner detaches both <input type="file"> elements, so the
  // in-flight `change` lands on a detached node and the chosen file is dropped
  // with no error ("pick a file, nothing happens").
  if (loading && !data) {
    return (
      <div>
        <h1 className="text-xl font-semibold text-slate-900 dark:text-zinc-100">Receipts</h1>
        <div className="flex justify-center py-16"><Spinner /></div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Receipts"
        description="Upload and manage receipts. Run OCR to extract data, then match to expenses."
        icon={<FileImage className="size-5" />}
      />

      {displayError && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{displayError}</p>
      )}

      {/* Upload area */}
      <Card
        className={cn(
          "mt-4 p-6 transition-colors",
          isDragActive && "border-primary-400 bg-primary-50/50",
        )}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <div className="flex flex-col items-center gap-3 text-center">
          <div className={cn(
            "flex size-12 items-center justify-center rounded-xl transition-colors",
            isDragActive ? "bg-primary-100 text-primary-700 dark:text-primary-300" : "bg-primary-50 text-primary-600",
          )}>
            <Upload className="size-6" />
          </div>
          <div>
            <p className="text-sm font-medium text-slate-900 dark:text-zinc-100">Upload a receipt</p>
            <p className="text-xs text-text-muted">
              Drag and drop, take a photo, or choose a file. JPG, PNG, WebP, PDF — max 10 MB.
            </p>
          </div>

          {/*
            Two separate file inputs for Android 14+ compatibility.
            Chrome on Android 14+ removed the camera tile from <input type="file" accept="image/*">
            — users see only the gallery/file picker. The capture="environment" input forces the
            rear camera directly. The standard file input handles gallery/PDF selection.
            On iOS Safari, capture="environment" also opens the rear camera directly.
            This two-input pattern is the recommended cross-platform approach.

            The accept list here is explicit (no image/*) on purpose: iOS only
            auto-transcodes HEIC → JPEG when the accepted types exclude HEIC,
            and validateReceiptFile rejects HEIC. Leave image/* in place and
            every iPhone photo fails after the shutter.
          */}
          <input
            ref={captureInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            multiple
            onChange={handleCaptureChange}
            className="hidden"
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            multiple
            onChange={handleFileChange}
            className="hidden"
          />

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              icon={<Camera className="size-4" />}
              loading={uploading}
              loadingLabel="Uploading…"
              onClick={() => captureInputRef.current?.click()}
            >
              Take photo
            </Button>
            <Button
              variant="secondary"
              icon={<Upload className="size-4" />}
              onClick={() => fileInputRef.current?.click()}
            >
              Choose file
            </Button>
          </div>
        </div>
      </Card>

      {/* Receipt list */}
      <div className="mt-6">
        <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">Uploaded receipts</h2>
        {receipts.length === 0 ? (
          <EmptyState
            title="No receipts uploaded"
            description="Take a photo of a receipt or upload a file to start tracking expenses."
          />
        ) : (
          <div className="mt-3 space-y-3">
            {receipts.map((r) => (
              <ReceiptCard
                key={r.id}
                receipt={r}
                processing={processingId === r.id}
                deleting={deletingId === r.id}
                onProcess={() => void handleProcessOcr(r.id)}
                onDelete={() => void handleDelete(r.id)}
                onMatch={() => setMatchModal(r)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Match modal */}
      {matchModal && (
        <MatchModal
          receipt={matchModal}
          onClose={() => setMatchModal(null)}
          onMatched={() => { setMatchModal(null); void refetch(); }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Receipt Card — with thumbnail preview
// ---------------------------------------------------------------------------

function ReceiptCard({
  receipt: r,
  processing,
  deleting,
  onProcess,
  onDelete,
  onMatch,
}: {
  receipt: Receipt;
  processing: boolean;
  deleting: boolean;
  onProcess: () => void;
  onDelete: () => void;
  onMatch: () => void;
}) {
  const statusCfg = OCR_STATUS_CONFIG[r.ocrStatus] ?? OCR_STATUS_CONFIG.PENDING;
  const StatusIcon = statusCfg.icon;
  const isImage = r.mimeType.startsWith("image/");

  return (
    <Card className="px-4 py-3">
      <div className="flex items-start gap-3">
        {/* Thumbnail */}
        <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100 dark:bg-zinc-800 sm:size-10">
          {isImage ? (
            // eslint-disable-next-line @next/next/no-img-element -- served from our own authenticated API, not static
            <img
              src={`/api/receipts/${r.id}/image`}
              alt={r.originalFilename}
              loading="lazy"
              className="size-full object-cover"
              onError={(e) => {
                // Fallback to icon on load error
                e.currentTarget.style.display = "none";
                e.currentTarget.nextElementSibling?.classList.remove("hidden");
              }}
            />
          ) : null}
          <div className={cn("flex size-full items-center justify-center", isImage && "hidden")}>
            <FileImage className="size-6 text-text-muted" />
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-slate-900 dark:text-zinc-100">{r.originalFilename}</p>
          <p className="text-xs text-text-muted">
            {formatFileSize(r.sizeBytes)} · {new Date(r.createdAt).toLocaleDateString("en-GB")}
            {r.expenseId ? " · Linked to expense" : ""}
          </p>
          <div className={cn("mt-1.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium", statusCfg.color)}>
            <StatusIcon className="size-3" />
            {statusCfg.label}
          </div>
          {r.ocrResult?.vendorName && (
            <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
              Vendor: {r.ocrResult.vendorName}
              {r.ocrResult.totalPence != null ? ` · £${(r.ocrResult.totalPence / 100).toFixed(2)}` : ""}
            </p>
          )}
          {r.ocrError && (
            <p className="mt-1 text-xs text-red-600 dark:text-red-400">{r.ocrError}</p>
          )}
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1">
          {r.ocrStatus === "PENDING" && (
            <Button
              variant="ghost"
              size="md"
              loading={processing}
              loadingLabel="Processing…"
              onClick={onProcess}
            >
              Run OCR
            </Button>
          )}
          {!r.expenseId && (
            <Button
              variant="ghost"
              size="md"
              icon={<Link2 className="size-4" />}
              onClick={onMatch}
            >
              Match
            </Button>
          )}
          <Button
            variant="ghost"
            size="md"
            loading={deleting}
            onClick={onDelete}
            icon={<Trash2 className="size-4 text-red-500" />}
            aria-label="Delete receipt"
          />
        </div>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Match Modal — mobile-optimized with full-screen on small viewports
// ---------------------------------------------------------------------------

function MatchModal({
  receipt,
  onClose,
  onMatched,
}: {
  receipt: Receipt;
  onClose: () => void;
  onMatched: () => void;
}) {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [matching, setMatching] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    clientApi<{ expenses: Expense[] }>("/api/expenses?unlinked=true")
      .then((data) => {
        if (mountedRef.current) setExpenses(data.expenses);
      })
      .catch(() => {
        // Fall back to empty list
      })
      .finally(() => {
        if (mountedRef.current) setLoading(false);
      });
    return () => { mountedRef.current = false; };
  }, []);

  async function handleMatch(expenseId: string) {
    setMatching(expenseId);
    setError(null);
    try {
      await clientApi<{ receipt: Receipt }>(`/api/receipts/${receipt.id}/match`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expenseId }),
      });
      onMatched();
    } catch (e) {
      if (mountedRef.current) setError(errorMessage(e, "Match failed"));
    } finally {
      if (mountedRef.current) setMatching(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/40 sm:items-center sm:p-4">
      <Card className="w-full max-h-[85vh] overflow-hidden rounded-t-2xl sm:rounded-2xl sm:max-w-lg">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-zinc-800 px-4 py-3 sm:px-6">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">Match receipt to expense</h2>
            <p className="truncate text-xs text-text-muted">
              &quot;{receipt.originalFilename}&quot;
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex size-11 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-600 dark:hover:text-zinc-400"
            aria-label="Close"
          >
            <X className="size-5" />
          </button>
        </div>

        {error && (
          <p role="alert" className="mx-4 mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 sm:mx-6">{error}</p>
        )}

        <div className="max-h-[60vh] overflow-y-auto">
          {loading ? (
            <div className="flex justify-center py-8"><Spinner /></div>
          ) : expenses.length === 0 ? (
            <p className="py-8 text-center text-sm text-text-muted">No unlinked expenses found.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-zinc-800">
              {expenses.map((exp) => (
                <button
                  key={exp.id}
                  type="button"
                  disabled={matching !== null}
                  onClick={() => void handleMatch(exp.id)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-zinc-800 disabled:opacity-50 sm:px-6"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-800 dark:text-zinc-200">{exp.description}</p>
                    <p className="text-xs text-text-muted">{new Date(exp.date).toLocaleDateString("en-GB")}</p>
                  </div>
                  <span className="text-sm font-medium text-slate-900 dark:text-zinc-100">£{(exp.amountPence / 100).toFixed(2)}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="border-t border-slate-100 dark:border-zinc-800 px-4 py-3 sm:px-6">
          <Button variant="secondary" size="md" fullWidth onClick={onClose}>Cancel</Button>
        </div>
      </Card>
    </div>
  );
}
