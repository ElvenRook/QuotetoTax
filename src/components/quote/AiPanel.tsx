"use client";

import { useEffect, useState } from "react";
import { Sparkles, Wand2, FileText, ShieldCheck, CalendarClock, ClipboardList, PenLine, ListPlus, Check, PlugZap } from "lucide-react";
import type { QuoteDto, LineItemDto } from "@/server/quotations";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/inputs";
import { cn } from "@/lib/cn";

type AiActionName =
  | "generateQuote"
  | "suggestLineItems"
  | "improveDescription"
  | "draftScope"
  | "draftSchedule"
  | "draftMethodStatement"
  | "draftRiskAssessment";

interface AiPanelProps {
  quote: QuoteDto;
  onPatch: (patch: Record<string, unknown>) => void;
}

interface AiResponse {
  output: Record<string, unknown>;
  action: AiActionName;
}

export function AiPanel({ quote, onPatch }: AiPanelProps) {
  const [loading, setLoading] = useState<AiActionName | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [instructions, setInstructions] = useState("");
  const [preview, setPreview] = useState<Record<string, unknown> | null>(null);
  const [mode, setMode] = useState<"unknown" | "offline" | "full">("unknown");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/ai");
        const body = await res.json();
        if (!res.ok || !body?.ok || cancelled) return;
        setMode(body.data?.configured ? "full" : "offline");
      } catch {
        // Leave mode "unknown"; the assistant still works via the fallback.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function run(action: AiActionName) {
    setLoading(action);
    setError(null);
    setPreview(null);
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, quotationId: quote.id, instructions: instructions.trim() || undefined }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body?.error ?? "AI could not complete this request.");
        return;
      }
      const data = body.data as AiResponse;
      setPreview(data.output);
    } catch {
      setError("Could not reach the AI assistant.");
    } finally {
      setLoading(null);
    }
  }

  function applyLineItems(output: { lineItems?: Array<Record<string, unknown>> }) {
    const suggested = (output.lineItems ?? []).map((it, i) =>
      toLineItem(it, i, quote.lineItems.length),
    );
    onPatch({ lineItems: [...quote.lineItems, ...suggested] });
  }

  return (
    <div className="space-y-4" data-testid="ai-panel">
      <div className="flex items-start gap-2 rounded-lg border border-blue-100 bg-blue-50/60 p-3">
        <Sparkles className="mt-0.5 size-4 shrink-0 text-blue-600" aria-hidden />
        <p className="text-xs text-blue-800">
          AI drafts content from your job details. Suggested figures are never charged to a customer until you confirm
          them, and anything AI-generated is always flagged for your review.
        </p>
      </div>

      {mode === "offline" ? (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/60 p-3" data-testid="offline-notice">
          <PlugZap className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
          <p className="text-xs text-amber-800">
            <span className="font-semibold">Offline starter mode.</span> Content is generated from built-in trade
            templates — add an <code className="rounded bg-amber-100 px-1">OPENAI_API_KEY</code> to your environment to
            unlock the full AI. Every suggestion still needs your review before it counts.
          </p>
        </div>
      ) : null}

      <div>
        <label htmlFor="ai-instructions" className="mb-1 block text-xs font-medium text-slate-500">
          Extra instructions (optional)
        </label>
        <Textarea
          id="ai-instructions"
          rows={2}
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          placeholder="e.g. Include copper pipework and a magnetic filter in the scope."
        />
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <ActionButton
          icon={<Wand2 className="size-4" aria-hidden />}
          label="Generate quotation"
          hint="Title + description + line items"
          loading={loading === "generateQuote"}
          onClick={() => void run("generateQuote")}
        />
        <ActionButton
          icon={<ListPlus className="size-4" aria-hidden />}
          label="Suggest line items"
          hint="Add items to the current scope"
          loading={loading === "suggestLineItems"}
          onClick={() => void run("suggestLineItems")}
        />
        <ActionButton
          icon={<PenLine className="size-4" aria-hidden />}
          label="Improve description"
          hint="Sharpen the job description"
          loading={loading === "improveDescription"}
          onClick={() => void run("improveDescription")}
        />
        <ActionButton
          icon={<ClipboardList className="size-4" aria-hidden />}
          label="Draft scope of works"
          hint="Scope, assumptions, exclusions"
          loading={loading === "draftScope"}
          onClick={() => void run("draftScope")}
        />
        <ActionButton
          icon={<CalendarClock className="size-4" aria-hidden />}
          label="Draft schedule"
          hint="Phased work plan"
          loading={loading === "draftSchedule"}
          onClick={() => void run("draftSchedule")}
        />
        <ActionButton
          icon={<FileText className="size-4" aria-hidden />}
          label="Draft method statement"
          hint="How the work will be done"
          loading={loading === "draftMethodStatement"}
          onClick={() => void run("draftMethodStatement")}
        />
        <ActionButton
          icon={<ShieldCheck className="size-4" aria-hidden />}
          label="Draft risk assessment"
          hint="HSE-style hazards + controls"
          loading={loading === "draftRiskAssessment"}
          onClick={() => void run("draftRiskAssessment")}
          className="sm:col-span-2"
        />
      </div>

      {error ? <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}

      {preview ? (
        <PreviewPane
          preview={preview}
          onApply={applyLineItems}
          onPatch={onPatch}
          onClose={() => setPreview(null)}
        />
      ) : null}
    </div>
  );
}

function ActionButton({
  icon,
  label,
  hint,
  loading,
  onClick,
  className,
}: {
  icon: React.ReactNode;
  label: string;
  hint: string;
  loading?: boolean;
  onClick: () => void;
  className?: string;
}) {
  return (
    <Button type="button" variant="secondary" onClick={onClick} loading={loading} loadingLabel="Thinking…" className={cn("justify-start px-3 text-left", className)}>
      {!loading && icon}
      <span className="flex flex-col items-start leading-tight">
        <span>{label}</span>
        <span className="text-xs font-normal text-slate-400">{hint}</span>
      </span>
    </Button>
  );
}

function PreviewPane({
  preview,
  onApply,
  onPatch,
  onClose,
}: {
  preview: Record<string, unknown>;
  onApply: (o: { lineItems?: Array<Record<string, unknown>> }) => void;
  onPatch: (patch: Record<string, unknown>) => void;
  onClose: () => void;
}) {
  const [applied, setApplied] = useState(false);
  const lineItems = preview.lineItems as Array<Record<string, unknown>> | undefined;

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
          <Sparkles className="size-4 text-blue-600" aria-hidden /> AI suggestion
        </p>
        <button type="button" onClick={onClose} className="text-sm text-slate-500 hover:text-slate-700">
          Close
        </button>
      </div>

      {preview.title ? <p className="mb-1 text-sm"><span className="font-medium">Title:</span> {preview.title as string}</p> : null}
      {preview.description ? (
        <p className="mb-3 text-sm text-slate-600"><span className="font-medium">Description:</span> {preview.description as string}</p>
      ) : null}

      {lineItems && lineItems.length > 0 ? (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {lineItems.map((it, i) => (
            <li key={i} className="flex items-start justify-between gap-2 px-3 py-2 text-sm">
              <span className="text-slate-700">{it.description as string}</span>
              <span className="shrink-0 text-xs text-slate-500">
                {(it.category as string)?.toLowerCase()} · qty {it.quantity as number}
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      {preview.scopeOfWork ? (
        <div className="mt-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Scope of works</p>
          <p className="mt-1 text-sm text-slate-600 whitespace-pre-wrap">{preview.scopeOfWork as string}</p>
        </div>
      ) : null}
      {preview.hazards ? (
        <div className="mt-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Risk assessment</p>
          <p className="mt-1 text-xs text-amber-700">
            Reviewed {(preview.hazards as unknown[]).length} hazards — confirm the controls before sending.
          </p>
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        {lineItems ? (
          <Button size="sm" onClick={() => { onApply({ lineItems }); setApplied(true); }} icon={applied ? <Check className="size-4" aria-hidden /> : <ListPlus className="size-4" aria-hidden />} disabled={applied}>
            {applied ? "Added to quotation" : "Add line items"}
          </Button>
        ) : null}
        {preview.description && preview.title ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => onPatch({ title: preview.title, description: preview.description })}
            icon={<Check className="size-4" aria-hidden />}
          >
            Use as job details
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function toLineItem(it: Record<string, unknown>, index: number, base: number): LineItemDto {
  const quantity = typeof it.quantity === "number" && it.quantity >= 0 ? it.quantity : 1;
  const isLabour = it.category === "LABOUR";
  return {
    id: `ai-${Date.now()}-${index}`,
    category: (it.category as LineItemDto["category"]) ?? "OTHER",
    description: String(it.description ?? ""),
    quantity,
    unit: String(it.unit ?? (isLabour ? "hrs" : "no.")),
    unitCostPence: typeof it.unitCostPence === "number" ? it.unitCostPence : null,
    labourHours: isLabour && typeof it.labourHours === "number" ? it.labourHours : null,
    labourRatePencePerHour: isLabour && typeof it.labourRatePencePerHour === "number" ? it.labourRatePencePerHour : null,
    markupBp: null,
    sortOrder: base + index,
    isManual: false,
    isAiSuggested: true,
    isConfirmed: false,
    subtotalPence: null,
    totalPence: null,
  };
}
