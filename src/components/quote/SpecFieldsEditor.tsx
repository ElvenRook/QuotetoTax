"use client";

import { useState } from "react";
import { Plus, Sparkles, Trash2, Wand2 } from "lucide-react";
import type { QuoteDto } from "@/server/quotations";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";
import { clientApi, ClientApiError } from "@/lib/client-api";
import { AI_REVIEW_WARNING_JSON } from "@/lib/ai-review";
import {
  TRADES,
  TRADE_OTHER,
  newSpecField,
  normaliseFieldValue,
  stringifySpecFields,
  tradeLabel,
  tradeSlugOf,
  type SpecField,
  type SpecFieldType,
} from "@/lib/spec";

interface DraftSpecResult {
  tradeType: string;
  fields: SpecField[];
}

export function SpecFieldsEditor({
  quote,
  onPatch,
}: {
  quote: QuoteDto;
  onPatch: (patch: Record<string, unknown>) => void;
}) {
  const [tradeValue, setTradeValue] = useState<string>(() => {
    const slug = tradeSlugOf(quote.tradeType);
    return slug && TRADES.some((t) => t.value === slug) ? slug : TRADE_OTHER;
  });
  const [customTrade, setCustomTrade] = useState<string>(() => {
    const slug = tradeSlugOf(quote.tradeType);
    return quote.tradeType && !TRADES.some((t) => t.value === slug) ? quote.tradeType : "";
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<DraftSpecResult | null>(null);

  // Keep the trade select in sync when the stored trade changes (e.g. after
  // applying an AI draft or loading a saved quotation). Documented "adjust
  // state when props change" render-phase pattern.
  const [lastTradeType, setLastTradeType] = useState(quote.tradeType);
  if (quote.tradeType !== lastTradeType) {
    setLastTradeType(quote.tradeType);
    const slug = tradeSlugOf(quote.tradeType);
    const known = Boolean(slug && TRADES.some((t) => t.value === slug));
    setTradeValue(known ? slug : TRADE_OTHER);
    setCustomTrade(quote.tradeType && !known ? quote.tradeType : "");
  }

  const selectedTrade = tradeValue === TRADE_OTHER ? customTrade.trim() : tradeValue;

  const updateFields = (fields: SpecField[]) =>
    onPatch({ tradeType: selectedTrade || null, specJson: fields.length > 0 ? stringifySpecFields(fields) : null });

  const patchField = (index: number, patch: Partial<SpecField>) => {
    const fields = [...quote.specFields];
    fields[index] = { ...fields[index], ...patch };
    updateFields(fields);
  };

  const patchValue = (index: number, raw: string | boolean) => {
    const f = quote.specFields[index];
    if (!f) return;
    const value = normaliseFieldValue(f, raw);
    patchField(index, { value });
  };

  const removeField = (index: number) => {
    const fields = quote.specFields.filter((_, i) => i !== index);
    updateFields(fields);
  };

  const addField = () => {
    updateFields([...quote.specFields, newSpecField(quote.specFields.length)]);
  };

  async function draft() {
    if (!selectedTrade) {
      setError("Pick a trade (or type a custom one) before drafting a spec sheet.");
      return;
    }
    setLoading(true);
    setError(null);
    setPreview(null);
    try {
      const data = await clientApi<{ output: DraftSpecResult }>("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "draftSpec", quotationId: quote.id, input: { tradeType: selectedTrade } }),
      });
      setPreview(data.output as DraftSpecResult);
    } catch (e) {
      setError(e instanceof ClientApiError && e.status === 0 ? "Could not reach the AI assistant." : (e instanceof Error ? e.message : "AI could not draft a spec sheet."));
    } finally {
      setLoading(false);
    }
  }

  function applyPreview() {
    if (!preview) return;
    onPatch({ tradeType: tradeSlugOf(preview.tradeType), specJson: stringifySpecFields(preview.fields), aiWarningsJson: AI_REVIEW_WARNING_JSON });
    setPreview(null);
  }

  return (
    <div className="space-y-4" data-testid="spec-fields-editor">
      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-zinc-700 dark:bg-zinc-800/70">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Trade / category" htmlFor="spec-trade" hint="Pick the trade — AI drafts the measurements that matter for it.">
            <Select id="spec-trade" value={tradeValue} onChange={(e) => setTradeValue(e.target.value)}>
              {TRADES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
              <option value={TRADE_OTHER}>Other / custom…</option>
            </Select>
          </Field>
          {tradeValue === TRADE_OTHER ? (
            <Field label="Custom trade" htmlFor="spec-custom">
              <Input
                id="spec-custom"
                value={customTrade}
                onChange={(e) => setCustomTrade(e.target.value)}
                placeholder="e.g. Pool maintenance"
              />
            </Field>
          ) : null}
        </div>
        <Button
          type="button"
          variant="secondary"
          size="md"
          onClick={() => void draft()}
          loading={loading}
          loadingLabel="Drafting…"
          disabled={!selectedTrade}
          icon={!loading ? <Wand2 className="size-4" aria-hidden /> : undefined}
          className="mt-3"
        >
          Draft spec sheet with AI
        </Button>
        {error ? <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p> : null}
      </div>

      {preview ? (
        <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-800 dark:text-zinc-200">
            <Sparkles className="size-4 text-blue-600" aria-hidden /> AI spec sheet — {preview.tradeType}
          </p>
          <p className="mt-1 text-xs text-slate-600">Review the fields below. Values are suggestions you can edit after applying.</p>
          <ul className="mt-3 divide-y divide-blue-100">
            {preview.fields.map((f, i) => (
              <li key={i} className="flex items-center justify-between gap-2 py-1.5 text-sm">
                <span className="min-w-0 truncate text-slate-800 dark:text-zinc-200">{f.label}</span>
                <span className="shrink-0 text-xs text-slate-500 dark:text-zinc-400">
                  {f.type}
                  {f.unit ? ` · ${f.unit}` : ""}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="md" onClick={applyPreview}>
              Apply spec sheet
            </Button>
            <Button size="md" variant="secondary" onClick={() => setPreview(null)}>
              Discard
            </Button>
          </div>
        </div>
      ) : null}

      {quote.specFields.length > 0 ? (
        <div className="rounded-lg border border-slate-200 p-3">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm font-semibold text-slate-800 dark:text-zinc-200">
              {quote.tradeType ? tradeLabel(quote.tradeType) : "Spec sheet"}
            </p>
            <button
              type="button"
              onClick={addField}
              className="flex min-h-11 items-center gap-1 rounded-md px-2 text-sm font-medium text-primary-700 dark:text-primary-400 hover:bg-primary-50"
            >
              <Plus className="size-4" aria-hidden /> Add field
            </button>
          </div>
          <div className="space-y-3">
            {quote.specFields.map((f, i) => (
              <SpecFieldRow
                key={`${f.key}-${i}`}
                field={f}
                onPatch={(patch) => patchField(i, patch)}
                onValue={(raw) => patchValue(i, raw)}
                onRemove={() => removeField(i)}
              />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SpecFieldRow({
  field,
  onPatch,
  onValue,
  onRemove,
}: {
  field: SpecField;
  onPatch: (patch: Partial<SpecField>) => void;
  onValue: (raw: string | boolean) => void;
  onRemove: () => void;
}) {
  return (
    <div className="rounded-lg border border-slate-200 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
          <Input
            aria-label="Field label"
            value={field.label}
            onChange={(e) => onPatch({ label: e.target.value })}
            placeholder="Label (e.g. Roof area)"
          />
          <div className="flex items-center gap-2">
            <Select
              aria-label="Field type"
              value={field.type}
              onChange={(e) => {
                const next = e.target.value as SpecFieldType;
                onPatch({ type: next, value: next === "boolean" ? false : undefined });
              }}
            >
              <option value="number">Number</option>
              <option value="text">Text</option>
              <option value="select">Select</option>
              <option value="boolean">Yes / No</option>
            </Select>
            <Input
              aria-label="Unit"
              value={field.unit ?? ""}
              onChange={(e) => onPatch({ unit: e.target.value || undefined })}
              placeholder="unit"
              className="w-20"
            />
            <button
              type="button"
              onClick={onRemove}
              aria-label={`Remove ${field.label || "field"}`}
              className="flex size-11 shrink-0 items-center justify-center rounded text-red-500 hover:bg-red-50"
            >
              <Trash2 className="size-4" aria-hidden />
            </button>
          </div>
        </div>
      </div>

      <div className="mt-2">
        {field.type === "boolean" ? (
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-zinc-300">
            <input
              type="checkbox"
              checked={field.value === true || field.value === "true"}
              onChange={(e) => onValue(e.target.checked)}
              className="size-4 rounded border-slate-300 text-primary-600 focus:ring-primary-600/20"
            />
            {field.value === true || field.value === "true" ? "Yes" : "No"}
          </label>
        ) : field.type === "select" ? (
          <div className="flex flex-col gap-2">
            <Select aria-label="Value" value={typeof field.value === "string" ? field.value : ""} onChange={(e) => onValue(e.target.value)}>
              <option value="">— select —</option>
              {(field.options ?? []).map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </Select>
            <Input
              aria-label="Options (comma separated)"
              value={(field.options ?? []).join(", ")}
              onChange={(e) =>
                onPatch({
                  options: e.target.value
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              placeholder="Options, comma separated"
            />
          </div>
        ) : (
          <BufferedValueInput
            field={field}
            onValue={onValue}
          />
        )}
      </div>

      {field.hint ? <p className="mt-1.5 text-xs text-slate-500 dark:text-zinc-400">{field.hint}</p> : null}
    </div>
  );
}

function BufferedValueInput({ field, onValue }: { field: SpecField; onValue: (raw: string) => void }) {
  const [buf, setBuf] = useState<string | null>(null);
  const display =
    buf ??
    (typeof field.value === "string" || typeof field.value === "number" ? String(field.value) : "");

  // When the stored value changes from outside (e.g. a save round-trip or a
  // type switch), reset the buffer so the input tracks the stored value again.
  // Documented "adjust state when props change" render-phase pattern.
  const [lastValue, setLastValue] = useState(field.value);
  if (field.value !== lastValue) {
    setLastValue(field.value);
    if (buf !== null) setBuf(null);
  }

  return (
    <Input
      aria-label={field.label || "Value"}
      type="text"
      inputMode={field.type === "number" ? "decimal" : undefined}
      autoComplete="off"
      value={display}
      onFocus={(e) => setBuf(e.target.value)}
      onChange={(e) => setBuf(e.target.value)}
      onBlur={(e) => {
        const raw = (buf ?? e.target.value).trim();
        setBuf(null);
        onValue(raw);
      }}
      placeholder={field.unit ? `e.g. 40 ${field.unit}` : "Value"}
    />
  );
}