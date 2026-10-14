"use client";

import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { Upload, X, CheckCircle2, AlertTriangle, FileSpreadsheet, Users, ClipboardPaste } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/inputs";
import { Spinner } from "@/components/ui/display";
import { clientApi, errorMessage } from "@/lib/client-api";
import {
  CLIENT_CSV_FIELDS,
  MAX_IMPORT_ROWS,
  MAX_LINES_PER_RECORD,
  type ImportMappingEntry,
} from "@/lib/csv-clients";

const MAX_FILE_BYTES = 1024 * 1024;

type Mode = "csv" | "block";

interface Payload {
  mode: Mode;
  text: string;
  linesPerRecord: number | null;
  mapping: Record<string, string | null> | null;
}

interface CustomFieldRow {
  id: string;
  name: string;
  type: string;
}

interface PreviewData {
  headers: string[];
  mapping: ImportMappingEntry[];
  customFields: CustomFieldRow[];
  totalRows: number;
  sampleRows: string[][];
  validCount: number;
  existingDuplicates: number;
  errors: { rowNumber: number; reason: string }[];
  errorCount: number;
  linesPerRecord?: number;
  partialLines?: number;
}

interface ImportResult {
  imported: number;
  skippedExisting: number;
  skippedInFile: number;
  validCount: number;
}

type Status = "pick" | "loading" | "preview" | "importing" | "done";

export function ImportClientsModal({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: (count: number) => void;
}) {
  const [mode, setMode] = useState<Mode>("csv");
  const [status, setStatus] = useState<Status>("pick");
  const [error, setError] = useState<string | null>(null);
  const [autoSwitched, setAutoSwitched] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [csvText, setCsvText] = useState<string | null>(null);
  const [blockText, setBlockText] = useState("");
  const [linesPerRecord, setLinesPerRecord] = useState<number | null>(null);
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [activeMapping, setActiveMapping] = useState<Record<string, string | null>>({});
  const [result, setResult] = useState<ImportResult | null>(null);
  const mounted = useRef(true);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPostedRef = useRef("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const doPost = useCallback(
    async (payload: Payload, confirm: boolean) => {
      setError(null);
      if (confirm) setStatus("importing");
      else setStatus("loading");
      try {
        const body: Record<string, unknown> = { mode: payload.mode };
        if (payload.mode === "csv") body.csv = payload.text;
        else {
          body.text = payload.text;
          if (payload.linesPerRecord) body.linesPerRecord = payload.linesPerRecord;
        }
        if (payload.mapping && Object.keys(payload.mapping).length > 0) body.mapping = payload.mapping;
        if (confirm) body.confirm = true;
        const data = await clientApi<
          { preview?: boolean; done?: boolean; linesPerRecord?: number; partialLines?: number } &
            Partial<PreviewData> &
            Partial<ImportResult>
        >(
          "/api/clients/import",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          },
        );
        if (!mounted.current) return;
        lastPostedRef.current = JSON.stringify(payload);
        if (confirm && data.done) {
          setResult({
            imported: data.imported ?? 0,
            skippedExisting: data.skippedExisting ?? 0,
            skippedInFile: data.skippedInFile ?? 0,
            validCount: data.validCount ?? 0,
          });
          setStatus("done");
          onImported(data.imported ?? 0);
        } else {
          setPreview({
            headers: data.headers ?? [],
            mapping: data.mapping ?? [],
            customFields: data.customFields ?? [],
            totalRows: data.totalRows ?? 0,
            sampleRows: data.sampleRows ?? [],
            validCount: data.validCount ?? 0,
            existingDuplicates: data.existingDuplicates ?? 0,
            errors: data.errors ?? [],
            errorCount: data.errorCount ?? 0,
            linesPerRecord: data.linesPerRecord,
            partialLines: data.partialLines ?? 0,
          });
          const toValue = (m: ImportMappingEntry) =>
            m.field ?? (m.customFieldId ? `custom:${m.customFieldId}` : m.newFieldName ? `new:${m.newFieldName}` : null);
          setActiveMapping(Object.fromEntries((data.mapping ?? []).map((m) => [m.header, toValue(m)])));
          if (payload.mode === "block" && payload.linesPerRecord == null && data.linesPerRecord) {
            setLinesPerRecord(data.linesPerRecord);
          }
          setStatus("preview");
        }
      } catch (e) {
        if (mounted.current) {
          setError(errorMessage(e, payload.mode === "csv" ? "Could not read that file" : "Could not read that text"));
          setStatus(preview ? "preview" : "pick");
        }
      }
    },
    [onImported, preview],
  );

  const schedulePost = useCallback(
    (payload: Payload, delay = 500) => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        if (JSON.stringify(payload) === lastPostedRef.current) return;
        void doPost(payload, false);
      }, delay);
    },
    [doPost],
  );

  async function handleFile(file: File) {
    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".csv") && !lower.endsWith(".txt")) {
      setError("That doesn't look like a CSV or text file. Choose a .csv/.txt export (e.g. from Excel or a scraper).");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError(`That file is ${(file.size / 1024 / 1024).toFixed(1)} MB — keep it under 1 MB (about ${MAX_IMPORT_ROWS.toLocaleString()} rows).`);
      return;
    }
    setFileName(file.name);
    try {
      const text = await file.text();
      if (!text.trim()) {
        setError("The file is empty — no rows to import.");
        return;
      }
      const lines = text.split(/\r?\n/).filter((l) => l.trim());
      const commaCount = (text.match(/,/g) ?? []).length;
      // Line-per-field scraped dumps have no meaningful delimiters — switch to paste mode.
      if (lines.length > 1 && commaCount < lines.length) {
        setMode("block");
        setBlockText(text);
        setAutoSwitched(true);
        void doPost({ mode: "block", text, linesPerRecord: null, mapping: null }, false);
        return;
      }
      setCsvText(text);
      void doPost({ mode: "csv", text, linesPerRecord: null, mapping: null }, false);
    } catch (e) {
      setError(errorMessage(e, "Could not read that file"));
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  }

  function switchMode(next: Mode) {
    if (next === mode) return;
    setMode(next);
    setError(null);
    setPreview(null);
    setActiveMapping({});
    setFileName(null);
    setAutoSwitched(false);
    lastPostedRef.current = "";
  }

  function changeMapping(header: string, value: string | null) {
    const next = { ...activeMapping, [header]: value };
    setActiveMapping(next);
    const text = mode === "csv" ? csvText ?? "" : blockText;
    if (!text) return;
    schedulePost({ mode, text, linesPerRecord, mapping: next });
  }

  function updateBlockText(value: string) {
    setBlockText(value);
    if (!value.trim()) return;
    schedulePost({ mode: "block", text: value, linesPerRecord, mapping: null }, 600);
  }

  function updateLinesPerRecord(value: number | null) {
    setLinesPerRecord(value);
    if (!blockText.trim()) return;
    if (value == null) {
      void doPost({ mode: "block", text: blockText, linesPerRecord: null, mapping: null }, false);
    } else {
      schedulePost({ mode: "block", text: blockText, linesPerRecord: value, mapping: null });
    }
  }

  async function confirmImport() {
    const text = mode === "csv" ? csvText : blockText;
    if (!text) return;
    await doPost({ mode, text, linesPerRecord, mapping: activeMapping }, true);
  }

  function mappingLabel(m: ImportMappingEntry, customFields: CustomFieldRow[]): string {
    if (m.field) return m.field;
    if (m.customFieldId) return customFields.find((f) => f.id === m.customFieldId)?.name ?? "Custom field";
    if (m.newFieldName) return `New field: ${m.newFieldName}`;
    return "(ignored)";
  }

  const mappedFields = Object.values(activeMapping).filter(Boolean);
  const readyCount = preview?.validCount ?? 0;
  const canImport = readyCount > 0 && status === "preview";
  const nothingMapped = mappedFields.length === 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Import clients"
        className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">Import clients</h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              {status === "done" ? "Your client list has been updated." : "Preview only — nothing is saved until you confirm."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={status === "importing"}
            className="flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40"
            aria-label="Close import"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        {error ? (
          <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        ) : null}

        {status === "pick" || status === "loading" || (mode === "block" && status === "preview") ? (
          <div className="mt-5">
            <div role="tablist" aria-label="Import format" className="inline-flex rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                role="tab"
                aria-selected={mode === "csv"}
                onClick={() => switchMode("csv")}
                className={`h-11 rounded-md px-4 text-sm font-medium ${
                  mode === "csv" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                CSV file
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "block"}
                onClick={() => switchMode("block")}
                className={`h-11 rounded-md px-4 text-sm font-medium ${
                  mode === "block" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Paste text
              </button>
            </div>

            {status === "loading" ? (
              <div className="flex justify-center py-16">
                <Spinner />
              </div>
            ) : mode === "csv" ? (
              <>
                <div
                  onDrop={onDrop}
                  onDragOver={(e) => e.preventDefault()}
                  className="mt-4 flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center"
                >
                  <FileSpreadsheet className="size-10 text-slate-500 dark:text-zinc-400" aria-hidden />
                  <div>
                    <p className="text-sm font-medium text-slate-800 dark:text-zinc-200">Drag your CSV file here, or</p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                      First row should be column headings (e.g. Name, Email, Phone). We&apos;ll match the rest for you — up to{" "}
                      {MAX_IMPORT_ROWS.toLocaleString()} rows.
                    </p>
                  </div>
                  <label htmlFor="csv-file" className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-lg bg-primary-700 px-4 text-sm font-medium text-white hover:bg-primary-800">
                    <Upload className="size-4" aria-hidden /> Choose a CSV file
                    <input
                      ref={fileInputRef}
                      id="csv-file"
                      type="file"
                      accept=".csv,.txt,text/csv,text/plain"
                      className="sr-only"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleFile(file);
                      }}
                    />
                  </label>
                </div>
                <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-slate-500 dark:text-zinc-400">
                  <Users className="size-3.5" aria-hidden /> Coming from Excel or your old bookkeeping? Your usual export works.
                </p>
              </>
            ) : (
              <div className="mt-4 space-y-3">
                <div>
                  <label htmlFor="block-text" className="text-sm font-medium text-slate-800 dark:text-zinc-200">
                    Paste your scraped text — one field per line
                  </label>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                    One client after another, same number of lines each (name, website, phone, …).
                  </p>
                  <Textarea
                    id="block-text"
                    rows={8}
                    className="mt-2"
                    placeholder={"e.g.\nSafe Gas Heating & Plumbing Ltd\nhttp://www.crawleyplumbers.co.uk/\n07846 750359\n36 The Mdw, Crawley RH10 3RQ\n…"}
                    value={blockText}
                    onChange={(e) => updateBlockText(e.target.value)}
                  />
                </div>
                {autoSwitched ? (
                  <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    This looks like line-per-field text (no columns), so we switched to paste mode automatically — check the
                    layout below.
                  </p>
                ) : null}
                <div className="flex flex-wrap items-center gap-2">
                  <label htmlFor="lines-per-record" className="text-sm font-medium text-slate-800 dark:text-zinc-200">
                    Lines per client
                  </label>
                  <Input
                    id="lines-per-record"
                    type="number"
                    min={1}
                    max={MAX_LINES_PER_RECORD}
                    className="w-24"
                    value={linesPerRecord ?? ""}
                    placeholder="auto"
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v === "") {
                        updateLinesPerRecord(null);
                        return;
                      }
                      const n = Number(v);
                      if (Number.isInteger(n) && n >= 1 && n <= MAX_LINES_PER_RECORD) updateLinesPerRecord(n);
                    }}
                  />
                  <Button variant="secondary" onClick={() => updateLinesPerRecord(null)}>
                    Auto
                  </Button>
                  <p className="flex items-center gap-1 text-xs text-slate-500 dark:text-zinc-400">
                    <ClipboardPaste className="size-3.5" aria-hidden /> “N/A” lines are ignored automatically.
                  </p>
                </div>
              </div>
            )}
          </div>
        ) : null}

        {(status === "preview" || status === "importing") && preview ? (
          <div className="mt-5 space-y-5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {fileName ? (
                <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-700">{fileName}</span>
              ) : null}
              <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-700">
                {preview.totalRows} row{preview.totalRows === 1 ? "" : "s"}
              </span>
              <span className="rounded-full bg-green-50 px-2.5 py-1 font-medium text-green-700">
                {readyCount} ready to import
              </span>
              {preview.existingDuplicates > 0 ? (
                <span className="rounded-full bg-amber-50 px-2.5 py-1 font-medium text-amber-700">
                  {preview.existingDuplicates} already in your list — skipped
                </span>
              ) : null}
              {preview.errorCount > 0 ? (
                <span className="rounded-full bg-red-50 px-2.5 py-1 font-medium text-red-700">
                  {preview.errorCount} need fixing
                </span>
              ) : null}
            </div>

            {preview.partialLines && preview.partialLines > 0 ? (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                The last record has {preview.partialLines} line{preview.partialLines === 1 ? "" : "s"} — skipped as incomplete.
              </p>
            ) : null}

            <section aria-label="Column mapping">
              <h3 className="text-sm font-semibold text-slate-900">Columns</h3>
              {nothingMapped ? (
                <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  {mode === "block"
                    ? "Nothing matched automatically — pick what each line contains below (one line must be the client name)."
                    : "We couldn't match the columns automatically. Check the file has a header row, then pick what each column contains below."}
                </p>
              ) : (
                <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                  {mode === "block"
                    ? "Suggested from the pattern — check the lines below. Unmatched lines can be mapped to a custom field (websites, socials, anything)."
                    : "Matched automatically — change a column below if it's wrong. Unmatched columns can be mapped to a custom field (websites, socials, anything)."}
                </p>
              )}
              <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {preview.mapping.map((m, i) => (
                  <li key={m.header} className="flex items-center gap-2">
                    <span
                      className="min-w-0 flex-1 truncate text-xs font-medium text-slate-600"
                      title={preview.sampleRows[0]?.[i] ? `${m.header} — e.g. “${preview.sampleRows[0][i]}”` : m.header}
                    >
                      {m.header}
                    </span>
                    <Select
                      aria-label={`Map column "${m.header}" to`}
                      value={activeMapping[m.header] ?? ""}
                      onChange={(e) => changeMapping(m.header, e.target.value || null)}
                      className="w-52"
                    >
                      <option value="">(ignore)</option>
                      {CLIENT_CSV_FIELDS.map((f) => (
                        <option key={f.value} value={f.value}>
                          {f.label}
                        </option>
                      ))}
                      {preview.customFields.length > 0 ? (
                        <optgroup label="Custom fields">
                          {preview.customFields.map((f) => (
                            <option key={f.id} value={`custom:${f.id}`}>
                              {f.name}
                            </option>
                          ))}
                        </optgroup>
                      ) : null}
                      <option value={m.newFieldName ? `new:${m.newFieldName}` : `new:${m.header}`}>Create a new field…</option>
                    </Select>
                  </li>
                ))}
              </ul>
            </section>

            {preview.sampleRows.length > 0 ? (
              <section aria-label="Preview of imported rows">
                <h3 className="text-sm font-semibold text-slate-900">Preview</h3>
                <div className="mt-2 overflow-x-auto rounded-lg border border-slate-200">
                  <div className="min-w-max">
                    <div className="flex border-b border-slate-200 bg-slate-50">
                      {preview.mapping.map((m, i) => (
                        <div key={`h-${i}`} className="w-40 truncate px-3 py-2 text-xs font-semibold text-slate-600">
                          {mappingLabel(m, preview.customFields)}
                        </div>
                      ))}
                    </div>
                    {preview.sampleRows.map((cells, r) => (
                      <div key={`r-${r}`} className="flex border-b border-slate-100 last:border-0">
                        {preview.mapping.map((m, c) => (
                          <div key={`c-${c}`} className="w-40 truncate px-3 py-2 text-xs text-slate-700 dark:text-zinc-300">
                            {cells[c] ?? ""}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            ) : null}

            {preview.errors.length > 0 ? (
              <section aria-label="Rows that need fixing">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  <AlertTriangle className="size-4 text-red-500" aria-hidden /> Rows that need fixing
                </h3>
                <ul className="mt-2 space-y-1">
                  {preview.errors.slice(0, 10).map((e) => (
                    <li key={e.rowNumber} className="text-xs text-red-700">
                      Row {e.rowNumber} — {e.reason}
                    </li>
                  ))}
                </ul>
                {preview.errorCount > 10 ? (
                  <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">…and {preview.errorCount - 10} more (all are skipped).</p>
                ) : null}
              </section>
            ) : null}

            {status === "importing" ? (
              <div className="flex justify-center border-t border-slate-100 py-10">
                <Spinner />
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
                <Button onClick={confirmImport} disabled={!canImport}>
                  Import {readyCount} client{readyCount === 1 ? "" : "s"}
                </Button>
                <Button variant="secondary" onClick={() => setStatus("pick")}>
                  {mode === "block" ? "Start over" : "Choose a different file"}
                </Button>
                {!canImport ? (
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    {nothingMapped
                      ? "Map at least one line to a client field (name is required)."
                      : "No valid rows yet — fix the errors above or choose another file."}
                  </p>
                ) : null}
              </div>
            )}
          </div>
        ) : null}

        {status === "done" && result ? (
          <div className="mt-5">
            <div className="flex items-start gap-3 rounded-xl bg-green-50 p-4">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-green-700 dark:text-green-400" aria-hidden />
              <div className="text-sm">
                <p className="font-semibold text-green-800">
                  Imported {result.imported} client{result.imported === 1 ? "" : "s"}
                </p>
                <ul className="mt-1.5 space-y-0.5 text-xs text-green-700 dark:text-green-400">
                  {result.skippedExisting > 0 ? (
                    <li>{result.skippedExisting} already in your list — not changed.</li>
                  ) : null}
                  {result.skippedInFile > 0 ? (
                    <li>{result.skippedInFile} appeared twice in the file — kept the first.</li>
                  ) : null}
                  {result.validCount > result.imported + result.skippedExisting + result.skippedInFile ? (
                    <li>{result.validCount - (result.imported + result.skippedExisting + result.skippedInFile)} failed validation — skipped.</li>
                  ) : null}
                </ul>
              </div>
            </div>
            <div className="mt-4 flex justify-end">
              <Button onClick={onClose}>Done</Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}