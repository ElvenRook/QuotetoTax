"use client";

import { useState, useRef } from "react";
import { Upload, X, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";
import { Card, Spinner } from "@/components/ui/display";
import { clientApi } from "@/lib/client-api";
import { parseExpenseCsv, parseAmountToPence, parseVatRateToBp } from "@/lib/csv-expenses";

interface HmrcCategory {
  id: string;
  name: string;
  code: string;
}

interface QuarterInfo {
  taxYear: number;
  quarter: number;
  startDate: string;
  endDate: string;
}

export function CsvImportModal({
  quarterId,
  quarter: _quarter,
  hmrcCategories,
  onClose,
  onSaved,
}: {
  quarterId: string;
  quarter: QuarterInfo;
  hmrcCategories: HmrcCategory[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [step, setStep] = useState<"upload" | "preview" | "importing">("upload");
  const [preview, setPreview] = useState<ReturnType<typeof parseExpenseCsv> | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState(hmrcCategories[0]?.id ?? "");
  const [importResult, setImportResult] = useState<{ imported: number; errors: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1024 * 1024) {
      setError("File too large (max 1 MB)");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result);
      const p = parseExpenseCsv(text);
      setPreview(p);
      setError(p.errors.length > 0 ? `${p.errors.length} row(s) have issues` : null);
      setStep("preview");
    };
    reader.readAsText(file);
  }

  function handlePaste(text: string) {
    if (!text.trim()) return;
    const p = parseExpenseCsv(text);
    setPreview(p);
    setError(p.errors.length > 0 ? `${p.errors.length} row(s) have issues` : null);
    setStep("preview");
  }

  async function runImport() {
    if (!preview || preview.rows.length === 0) return;
    setImporting(true);
    setError(null);
    setStep("importing");

    let imported = 0;
    let importErrors = 0;

    for (const row of preview.rows) {
      // Find HMRC category by name match or use selected default
      const matchedCat = hmrcCategories.find(
        (c) => c.name.toLowerCase() === row.category.toLowerCase() || c.code.toLowerCase() === row.category.toLowerCase(),
      );
      const catId = matchedCat?.id ?? selectedCategoryId;

      if (!catId || !row.date || !row.description) {
        importErrors++;
        continue;
      }

      try {
        // Optional vat_rate column ("20", "20%"); amount is the gross total.
        const vatRateBp = row.vat_rate ? parseVatRateToBp(row.vat_rate) : null;
        await clientApi(`/api/tax-quarters/${quarterId}/expenses`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            taxQuarterId: quarterId,
            hmrcCategoryId: catId,
            date: row.date,
            description: row.description,
            amountPence: parseAmountToPence(row.amount),
            vatRateBp,
          }),
        });
        imported++;
      } catch {
        importErrors++;
      }
    }

    setImportResult({ imported, errors: importErrors });
    if (imported > 0) onSaved();
    setImporting(false);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-2xl rounded-xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-lg font-semibold text-slate-900">Import expenses from CSV</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex size-9 items-center justify-center rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="px-5 py-4">
          {step === "upload" && (
            <div className="space-y-4">
              <p className="text-sm text-slate-600">
                Upload a CSV with columns: <strong>date</strong>, <strong>description</strong>, <strong>amount</strong>, and optionally <strong>category</strong> and <strong>vat_rate</strong>.
                Dates should be YYYY-MM-DD or DD/MM/YYYY. Amounts in pounds (e.g. 25.50), inclusive of VAT. vat_rate is a percentage (e.g. 20 or 20%).
              </p>

              <div className="flex items-center gap-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.txt"
                  className="hidden"
                  onChange={handleFile}
                />
                <Button variant="secondary" icon={<Upload className="size-4" />} onClick={() => fileInputRef.current?.click()}>
                  Choose CSV file
                </Button>
                <span className="text-sm text-slate-500 dark:text-zinc-400">or</span>
              </div>

              <div>
                <Field label="Paste CSV data" htmlFor="csvPaste">
                  <textarea
                    id="csvPaste"
                    rows={6}
                    className="w-full rounded-lg border border-slate-500 px-3 py-2 text-sm font-mono"
                    placeholder="date,description,amount,category&#10;2026-04-10,Office paper,15.99,office&#10;2026-04-12,Fuel,45.00,travel"
                    onChange={(e) => handlePaste(e.target.value)}
                  />
                </Field>
              </div>
            </div>
          )}

          {step === "preview" && preview && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-sm text-slate-600">
                  Found <strong>{preview.rows.length}</strong> row(s) to import.
                </p>
                <Button variant="ghost" size="sm" onClick={() => { setStep("upload"); setPreview(null); }}>
                  Back
                </Button>
              </div>

              {preview.errors.length > 0 && (
                <div className="rounded-lg bg-amber-50 px-3 py-2">
                  <p className="flex items-center gap-1.5 text-sm font-medium text-amber-800">
                    <AlertTriangle className="size-4" /> {preview.errors.length} validation issue(s)
                  </p>
                  <ul className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                    {preview.errors.slice(0, 5).map((err, i) => (
                      <li key={i}>Row {err.row}, {err.column}: {err.message}</li>
                    ))}
                    {preview.errors.length > 5 && <li>…and {preview.errors.length - 5} more</li>}
                  </ul>
                </div>
              )}

              <Field label="Default HMRC category (for rows without a category match)" htmlFor="defaultCat">
                <Select id="defaultCat" value={selectedCategoryId} onChange={(e) => setSelectedCategoryId(e.target.value)}>
                  {hmrcCategories.map((cat) => (
                    <option key={cat.id} value={cat.id}>{cat.name}</option>
                  ))}
                </Select>
              </Field>

              <Card className="max-h-60 overflow-auto">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-xs text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Description</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                      <th className="px-3 py-2">Category</th>
                      {preview.mapping.vat_rate && <th className="px-3 py-2">VAT</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {preview.rows.slice(0, 50).map((row, i) => (
                      <tr key={i} className="text-slate-700 dark:text-zinc-300">
                        <td className="px-3 py-1.5 whitespace-nowrap">{row.date}</td>
                        <td className="px-3 py-1.5 truncate max-w-[200px]">{row.description}</td>
                        <td className="px-3 py-1.5 text-right whitespace-nowrap">{row.amount}</td>
                        <td className="px-3 py-1.5 text-slate-500 dark:text-zinc-400">{row.category || "—"}</td>
                        {preview.mapping.vat_rate && (
                          <td className="px-3 py-1.5 text-slate-500 dark:text-zinc-400">{row.vat_rate || "—"}</td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {preview.rows.length > 50 && (
                  <p className="px-3 py-2 text-xs text-slate-500 dark:text-zinc-400">…and {preview.rows.length - 50} more rows</p>
                )}
              </Card>
            </div>
          )}

          {step === "importing" && (
            <div className="flex flex-col items-center gap-3 py-8">
              <Spinner />
              <p className="text-sm text-slate-600">Importing expenses…</p>
            </div>
          )}

          {importResult && (
            <div className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">
              Imported {importResult.imported} expense(s)
              {importResult.errors > 0 ? `, ${importResult.errors} failed` : ""}.
            </div>
          )}

          {error && (
            <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">
          <Button variant="ghost" onClick={onClose}>
            {importResult ? "Close" : "Cancel"}
          </Button>
          {step === "preview" && preview && preview.rows.length > 0 && (
            <Button loading={importing} loadingLabel="Importing…" onClick={() => void runImport()}>
              Import {preview.rows.length} expense(s)
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
