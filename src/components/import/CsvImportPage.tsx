"use client";

import { useCallback, useRef, useState, type DragEvent } from "react";
import {
  Upload,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
  ClipboardPaste,
  Download,
  RotateCcw,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/inputs";
import { Card, Spinner, PageHeader } from "@/components/ui/display";
import { clientApi, errorMessage } from "@/lib/client-api";
import type { ImportType, ImportMappingEntry, RowError } from "@/lib/import-engine/types";
import { ImportProgress, type ImportCompleteResult } from "@/components/import/ImportProgress";
import { generateErrorCsv, downloadErrorCsv } from "@/lib/import-engine/error-recovery";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface PreviewData {
  headers: string[];
  mapping: ImportMappingEntry[];
  sampleRows: Record<string, string>[];
  totalRows: number;
  validCount: number;
  errorCount: number;
  errors: RowError[];
}

interface ImportResult {
  imported: number;
  skippedExisting: number;
  skippedInFile: number;
  errorCount: number;
  errors: RowError[];
}

type Status = "pick" | "loading" | "preview" | "importing" | "background" | "done";

interface ImportTypeConfig {
  type: ImportType;
  label: string;
  description: string;
  /** Extra options sent to the API (e.g. depth for invoices). */
  extraBody?: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function CsvImportPage({ config }: { config: ImportTypeConfig }) {
  const [status, setStatus] = useState<Status>("pick");
  const [error, setError] = useState<string | null>(null);
  const [csvText, setCsvText] = useState<string | null>(null);
  const [pasteText, setPasteText] = useState("");
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [activeMapping, setActiveMapping] = useState<Record<string, string | null>>({});
  const [result, setResult] = useState<ImportResult | null>(null);
  const [backgroundJobId, setBackgroundJobId] = useState<string | null>(null);
  const [backgroundResult, setBackgroundResult] = useState<ImportCompleteResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // -------------------------------------------------------------------------
  // API calls
  // -------------------------------------------------------------------------

  async function doPreview(text: string) {
    setStatus("loading");
    setError(null);
    try {
      const body: Record<string, unknown> = { csv: text };
      if (Object.keys(activeMapping).length > 0) body.mapping = activeMapping;
      if (config.extraBody) Object.assign(body, config.extraBody);

      const data = await clientApi<PreviewData & { preview: boolean }>(
        `/api/import/${config.type}`,
        { method: "POST", body: JSON.stringify(body) },
      );
      setPreview(data);
      setActiveMapping(data.mapping.reduce<Record<string, string | null>>((acc, m) => {
        acc[m.header] = m.field;
        return acc;
      }, {}));
      setStatus("preview");
    } catch (e) {
      setError(errorMessage(e, "Failed to parse CSV"));
      setStatus("pick");
    }
  }

  // -------------------------------------------------------------------------
  // File handling
  // -------------------------------------------------------------------------

  const processFile = useCallback(
    (text: string, _name: string) => {
      setCsvText(text);
      doPreview(text);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [config.type],
  );

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError("File too large (max 2 MB)");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => processFile(String(reader.result), file.name);
    reader.readAsText(file);
  }

  function handleDrop(e: DragEvent) {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError("File too large (max 2 MB)");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => processFile(String(reader.result), file.name);
    reader.readAsText(file);
  }

  function handlePasteSubmit() {
    if (!pasteText.trim()) return;
    processFile(pasteText, "pasted CSV");
  }

  async function doConfirm() {
    if (!csvText) return;
    setStatus("importing");
    setError(null);
    try {
      const body: Record<string, unknown> = {
        csv: csvText,
        confirm: true,
        mapping: activeMapping,
      };
      if (config.extraBody) Object.assign(body, config.extraBody);

      const data = await clientApi<ImportResult & { done?: boolean; background?: boolean; jobId?: string }>(
        `/api/import/${config.type}`,
        { method: "POST", body: JSON.stringify(body) },
      );

      // Background job — large import queued for async processing
      if (data.background && data.jobId) {
        setBackgroundJobId(data.jobId);
        setStatus("background");
        return;
      }

      // Synchronous result
      setResult(data);
      setStatus("done");
    } catch (e) {
      setError(errorMessage(e, "Import failed"));
      setStatus("preview");
    }
  }

  // -------------------------------------------------------------------------
  // Template download
  // -------------------------------------------------------------------------

  function downloadTemplate() {
    fetch(`/api/import/${config.type}`)
      .then((r) => r.json())
      .then((data: { ok: boolean; data?: { csv?: string } }) => {
        const csv = data?.data?.csv;
        if (csv) {
          const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `${config.type}-template.csv`;
          a.click();
          URL.revokeObjectURL(url);
        }
      })
      .catch(() => {
        // Silently fail — template download is nice-to-have
      });
  }

  // -------------------------------------------------------------------------
  // Background job completion
  // -------------------------------------------------------------------------

  function handleBackgroundComplete(result: ImportCompleteResult) {
    setBackgroundResult(result);
    setStatus("done");
  }

  // -------------------------------------------------------------------------
  // Error download
  // -------------------------------------------------------------------------

  function handleDownloadErrors(errors: RowError[]) {
    if (!csvText || errors.length === 0) return;
    const errorCsv = generateErrorCsv(csvText, errors);
    if (errorCsv) {
      downloadErrorCsv(errorCsv, `${config.type}-errors.csv`);
    }
  }

  // -------------------------------------------------------------------------
  // Reset
  // -------------------------------------------------------------------------

  function reset() {
    setStatus("pick");
    setError(null);
    setCsvText(null);
    setPasteText("");
    setPreview(null);
    setActiveMapping({});
    setResult(null);
    setBackgroundJobId(null);
    setBackgroundResult(null);
  }

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Import ${config.label}`}
        description={config.description}
        icon={<FileSpreadsheet className="size-6" aria-hidden />}
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" size="md" onClick={downloadTemplate}>
              <Download className="size-4 mr-2" aria-hidden />
              Download template
            </Button>
            <Link href="/import">
              <Button variant="ghost" size="md">Back to Import</Button>
            </Link>
          </div>
        }
      />

      {error && (
        <Card className="flex items-start gap-3 border-red-200 bg-red-50 p-4 dark:border-red-800 dark:bg-red-950/30">
          <AlertTriangle className="size-5 shrink-0 text-red-600 dark:text-red-400" />
          <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
        </Card>
      )}

      {/* Step 1: Pick file or paste */}
      {status === "pick" && (
        <Card className="space-y-6 p-6">
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDrop}
            className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-8 transition-colors hover:border-primary-400 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:border-primary-600"
          >
            <Upload className="mb-3 size-10 text-text-muted" />
            <p className="mb-1 text-sm font-medium text-slate-700 dark:text-zinc-300">
              Drop a CSV file here, or
            </p>
            <Button
              variant="secondary"
              size="md"
              onClick={() => fileInputRef.current?.click()}
              className="mt-2"
            >
              <FileSpreadsheet className="size-4 mr-2" aria-hidden />
              Choose file
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.tsv,.txt"
              onChange={handleFile}
              className="hidden"
            />
            <p className="mt-2 text-xs text-slate-500 dark:text-zinc-400">
              Max 2 MB. CSV or TSV format.
            </p>
          </div>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200 dark:border-zinc-700" />
            </div>
            <div className="relative flex justify-center text-sm">
              <span className="bg-white px-3 text-slate-500 dark:bg-zinc-900 dark:text-zinc-400">
                or paste CSV data
              </span>
            </div>
          </div>

          <div className="space-y-3">
            <Textarea
              placeholder="Paste CSV data here..."
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={6}
              className="font-mono text-xs"
            />
            <Button
              variant="primary"
              size="md"
              onClick={handlePasteSubmit}
              disabled={!pasteText.trim()}
            >
              <ClipboardPaste className="size-4 mr-2" aria-hidden />
              Parse pasted data
            </Button>
          </div>
        </Card>
      )}

      {/* Step 1.5: Loading */}
      {status === "loading" && (
        <Card className="flex flex-col items-center justify-center p-12">
          <Spinner />
          <p className="mt-4 text-sm text-slate-500 dark:text-zinc-400">
            Parsing and validating your data...
          </p>
        </Card>
      )}

      {/* Step 2: Preview & mapping */}
      {status === "preview" && preview && (
        <PreviewPanel
          preview={preview}
          mapping={activeMapping}
          onMappingChange={setActiveMapping}
          onConfirm={doConfirm}
          onReset={reset}
        />
      )}

      {/* Step 3: Importing */}
      {status === "importing" && (
        <Card className="flex flex-col items-center justify-center p-12">
          <Spinner />
          <p className="mt-4 text-sm text-slate-500 dark:text-zinc-400">
            Importing your data...
          </p>
        </Card>
      )}

      {/* Step 3b: Background job in progress */}
      {status === "background" && backgroundJobId && (
        <ImportProgress
          jobId={backgroundJobId}
          onComplete={handleBackgroundComplete}
          onDownloadErrors={handleDownloadErrors}
        />
      )}

      {/* Step 4: Done (synchronous result) */}
      {status === "done" && result && (
        <Card className="space-y-4 p-6">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="size-8 text-green-700 dark:text-green-400" />
            <div>
              <h3 className="text-lg font-semibold text-slate-900 dark:text-zinc-100">
                Import complete
              </h3>
              <p className="text-sm text-slate-500 dark:text-zinc-400">
                {result.imported} record{result.imported !== 1 ? "s" : ""} imported
                {result.skippedExisting > 0 && `, ${result.skippedExisting} duplicate${result.skippedExisting !== 1 ? "s" : ""} skipped`}
                {result.skippedInFile > 0 && `, ${result.skippedInFile} in-file duplicate${result.skippedInFile !== 1 ? "s" : ""}`}
              </p>
            </div>
          </div>

          {result.errors.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/30">
              <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
                {result.errors.length} row{result.errors.length !== 1 ? "s" : ""} had errors and were skipped
              </p>
              <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs text-amber-700 dark:text-amber-400">
                {result.errors.slice(0, 20).map((err, i) => (
                  <li key={i}>
                    Row {err.row}, {err.column}: {err.message}
                  </li>
                ))}
                {result.errors.length > 20 && (
                  <li>...and {result.errors.length - 20} more</li>
                )}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            {result.errors.length > 0 && (
              <Button
                variant="secondary"
                size="md"
                onClick={() => handleDownloadErrors(result.errors)}
              >
                <Download className="size-4 mr-2" aria-hidden />
                Download error rows
              </Button>
            )}
            <Button variant="primary" size="md" onClick={reset}>
              <RotateCcw className="size-4 mr-2" aria-hidden />
              Import more
            </Button>
            <Link href="/import">
              <Button variant="ghost" size="md">Back to Import</Button>
            </Link>
          </div>
        </Card>
      )}

      {/* Step 4b: Done (background job result) */}
      {status === "done" && backgroundResult && (
        <Card className="space-y-4 p-6">
          <div className="flex items-center gap-3">
            {backgroundResult.status === "completed" ? (
              <CheckCircle2 className="size-8 text-green-700 dark:text-green-400" />
            ) : (
              <AlertTriangle className="size-8 text-red-600 dark:text-red-400" />
            )}
            <div>
              <h3 className="text-lg font-semibold text-slate-900 dark:text-zinc-100">
                {backgroundResult.status === "completed" ? "Import complete" : "Import failed"}
              </h3>
              <p className="text-sm text-slate-500 dark:text-zinc-400">
                {backgroundResult.importedCount} record{backgroundResult.importedCount !== 1 ? "s" : ""} imported
                {backgroundResult.skippedExistingCount > 0 && `, ${backgroundResult.skippedExistingCount} duplicate${backgroundResult.skippedExistingCount !== 1 ? "s" : ""} skipped`}
                {backgroundResult.skippedInFileCount > 0 && `, ${backgroundResult.skippedInFileCount} in-file duplicate${backgroundResult.skippedInFileCount !== 1 ? "s" : ""}`}
              </p>
            </div>
          </div>

          {backgroundResult.errorCount > 0 && backgroundResult.errors.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/30">
              <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
                {backgroundResult.errorCount} row{backgroundResult.errorCount !== 1 ? "s" : ""} had errors and were skipped
              </p>
              <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs text-amber-700 dark:text-amber-400">
                {backgroundResult.errors.slice(0, 20).map((err, i) => (
                  <li key={i}>
                    Row {err.row}, {err.column}: {err.message}
                  </li>
                ))}
                {backgroundResult.errors.length > 20 && (
                  <li>...and {backgroundResult.errors.length - 20} more</li>
                )}
              </ul>
            </div>
          )}

          {backgroundResult.errorMessage && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-4 dark:border-red-800 dark:bg-red-950/30">
              <p className="text-sm text-red-700 dark:text-red-300">{backgroundResult.errorMessage}</p>
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            {backgroundResult.errorCount > 0 && (
              <Button
                variant="secondary"
                size="md"
                onClick={() => handleDownloadErrors(backgroundResult.errors)}
              >
                <Download className="size-4 mr-2" aria-hidden />
                Download error rows
              </Button>
            )}
            <Button variant="primary" size="md" onClick={reset}>
              <RotateCcw className="size-4 mr-2" aria-hidden />
              Import more
            </Button>
            <Link href="/import">
              <Button variant="ghost" size="md">Back to Import</Button>
            </Link>
          </div>
        </Card>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Preview sub-component
// ---------------------------------------------------------------------------

function PreviewPanel({
  preview,
  mapping,
  onMappingChange,
  onConfirm,
  onReset,
}: {
  preview: PreviewData;
  mapping: Record<string, string | null>;
  onMappingChange: (m: Record<string, string | null>) => void;
  onConfirm: () => void;
  onReset: () => void;
}) {

  return (
    <div className="space-y-4">
      {/* Summary */}
      <Card className="flex flex-wrap items-center gap-4 p-4">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="size-5 text-slate-500 dark:text-zinc-400" />
          <span className="text-sm font-medium text-slate-700 dark:text-zinc-300">
            {preview.totalRows} row{preview.totalRows !== 1 ? "s" : ""} found
          </span>
        </div>
        <span className="text-sm text-green-700 dark:text-green-400">
          {preview.validCount} valid
        </span>
        {preview.errorCount > 0 && (
          <span className="text-sm text-red-600 dark:text-red-400">
            {preview.errorCount} error{preview.errorCount !== 1 ? "s" : ""}
          </span>
        )}
      </Card>

      {/* Column mapping */}
      <Card className="p-4">
        <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-zinc-100">
          Column Mapping
        </h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {preview.mapping.map((m) => (
            <div key={m.header} className="flex items-center gap-2">
              <span className="min-w-0 truncate text-xs text-slate-600 dark:text-zinc-400">
                {m.header}
              </span>
              <span className="text-xs text-slate-500 dark:text-zinc-400">→</span>
              <select
                value={mapping[m.header] ?? ""}
                onChange={(e) =>
                  onMappingChange({
                    ...mapping,
                    [m.header]: e.target.value || null,
                  })
                }
                className="min-w-0 flex-1 rounded border border-slate-200 bg-white px-2 py-2.5 text-xs min-h-11 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
              >
                <option value="">Ignore</option>
                {preview.mapping
                  .filter((pm) => pm.field)
                  .map((pm) => (
                    <option key={pm.field} value={pm.field!}>
                      {pm.field}
                    </option>
                  ))}
              </select>
            </div>
          ))}
        </div>
      </Card>

      {/* Sample rows */}
      {preview.sampleRows.length > 0 && (
        <Card className="p-4">
          <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-zinc-100">
            Sample Data (first {preview.sampleRows.length} rows)
          </h3>
          <div className="overflow-x-auto">
            <div className="min-w-[600px] space-y-2">
              {/* Header */}
              <div className="flex gap-2 text-xs font-medium text-slate-500 dark:text-zinc-400">
                {Object.keys(preview.sampleRows[0] ?? {}).map((key) => (
                  <div key={key} className="min-w-[120px] flex-1 truncate">
                    {key}
                  </div>
                ))}
              </div>
              {/* Rows */}
              {preview.sampleRows.map((row, i) => (
                <div
                  key={i}
                  className="flex gap-2 border-t border-slate-100 py-1 text-xs text-slate-700 dark:border-zinc-800 dark:text-zinc-300"
                >
                  {Object.values(row).map((val, j) => (
                    <div key={j} className="min-w-[120px] flex-1 truncate">
                      {val || "—"}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}

      {/* Errors */}
      {preview.errors.length > 0 && (
        <Card className="border-red-200 bg-red-50 p-4 dark:border-red-800 dark:bg-red-950/30">
          <h3 className="mb-2 text-sm font-semibold text-red-800 dark:text-red-300">
            Validation Errors
          </h3>
          <ul className="max-h-40 space-y-1 overflow-y-auto text-xs text-red-700 dark:text-red-400">
            {preview.errors.slice(0, 20).map((err, i) => (
              <li key={i}>
                Row {err.row}, {err.column}: {err.message}
                {err.value && ` (got: "${err.value}")`}
              </li>
            ))}
            {preview.errors.length > 20 && (
              <li>...and {preview.errors.length - 20} more</li>
            )}
          </ul>
        </Card>
      )}

      {/* Actions */}
      <div className="flex gap-3">
        <Button
          variant="primary"
          size="md"
          onClick={onConfirm}
          disabled={preview.validCount === 0}
        >
          Import {preview.validCount} record{preview.validCount !== 1 ? "s" : ""}
        </Button>
        <Button variant="secondary" size="md" onClick={onReset}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
