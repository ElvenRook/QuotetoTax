"use client";

import { useEffect, useState } from "react";
import { Sparkles, Wand2, FileText, ShieldCheck, CalendarClock, ClipboardList, PenLine, ListPlus, Check, PlugZap } from "lucide-react";
import type { QuoteDto, LineItemDto } from "@/server/quotations";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/inputs";
import { cn } from "@/lib/cn";
import { clientApi, ClientApiError } from "@/lib/client-api";
import { AI_REVIEW_WARNING_JSON } from "@/lib/ai-review";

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
        const data = await clientApi<{ configured: boolean }>("/api/ai");
        if (cancelled) return;
        setMode(data?.configured ? "full" : "offline");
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
      const data = await clientApi<AiResponse>("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, quotationId: quote.id, instructions: instructions.trim() || undefined }),
      });
      setPreview(data.output);
    } catch (e) {
      setError(e instanceof ClientApiError && e.status === 0 ? "Could not reach the AI assistant." : (e instanceof Error ? e.message : "AI could not complete this request."));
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

  // Text content drafted by AI must be reviewed before the quotation can be
  // sent. Line items are excluded here — they are separately gated through
  // isAiSuggested/isConfirmed until individually confirmed.
  const flagPatch = (p: Record<string, unknown>) => onPatch({ ...p, aiWarningsJson: AI_REVIEW_WARNING_JSON });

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
          <PlugZap className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden />
          <p className="text-xs text-amber-800">
            <span className="font-semibold">Offline starter mode.</span> Content is generated from built-in trade
            templates — add <code className="rounded bg-amber-100 px-1">OLLAMA_API_KEY</code> or{" "}
            <code className="rounded bg-amber-100 px-1">OPENAI_API_KEY</code> to your environment to
            unlock the full AI. Every suggestion still needs your review before it counts.
          </p>
        </div>
      ) : null}

      <div>
        <label htmlFor="ai-instructions" className="mb-1 block text-xs font-medium text-slate-500 dark:text-zinc-400">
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
          disabled={loading !== null}
          onClick={() => void run("generateQuote")}
        />
        <ActionButton
          icon={<ListPlus className="size-4" aria-hidden />}
          label="Suggest line items"
          hint="Add items to the current scope"
          loading={loading === "suggestLineItems"}
          disabled={loading !== null}
          onClick={() => void run("suggestLineItems")}
        />
        <ActionButton
          icon={<PenLine className="size-4" aria-hidden />}
          label="Improve description"
          hint="Sharpen the job description"
          loading={loading === "improveDescription"}
          disabled={loading !== null}
          onClick={() => void run("improveDescription")}
        />
        <ActionButton
          icon={<ClipboardList className="size-4" aria-hidden />}
          label="Draft scope of works"
          hint="Scope, assumptions, exclusions"
          loading={loading === "draftScope"}
          disabled={loading !== null}
          onClick={() => void run("draftScope")}
        />
        <ActionButton
          icon={<CalendarClock className="size-4" aria-hidden />}
          label="Draft schedule"
          hint="Phased work plan"
          loading={loading === "draftSchedule"}
          disabled={loading !== null}
          onClick={() => void run("draftSchedule")}
        />
        <ActionButton
          icon={<FileText className="size-4" aria-hidden />}
          label="Draft method statement"
          hint="How the work will be done"
          loading={loading === "draftMethodStatement"}
          disabled={loading !== null}
          onClick={() => void run("draftMethodStatement")}
        />
        <ActionButton
          icon={<ShieldCheck className="size-4" aria-hidden />}
          label="Draft risk assessment"
          hint="HSE-style hazards + controls"
          loading={loading === "draftRiskAssessment"}
          disabled={loading !== null}
          onClick={() => void run("draftRiskAssessment")}
          className="sm:col-span-2"
        />
      </div>

      {error ? <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}

      {preview ? (
        <PreviewPane
          preview={preview}
          onApply={applyLineItems}
          onPatch={flagPatch}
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
  disabled,
  onClick,
  className,
}: {
  icon: React.ReactNode;
  label: string;
  hint: string;
  loading?: boolean;
  disabled?: boolean;
  onClick: () => void;
  className?: string;
}) {
  return (
    <Button type="button" variant="secondary" onClick={onClick} loading={loading} disabled={disabled} loadingLabel="Thinking…" className={cn("justify-start px-3 text-left", className)}>
      {!loading && icon}
      <span className="flex flex-col items-start leading-tight">
        <span>{label}</span>
        <span className="text-xs font-normal text-slate-500 dark:text-zinc-400">{hint}</span>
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
  const [applied, setApplied] = useState<Set<string>>(() => new Set());
  // Reset applied state when a new preview arrives. Documented "adjust state
  // when props change" render-phase pattern (preview is a fresh object per run).
  const [lastPreview, setLastPreview] = useState(preview);
  if (preview !== lastPreview) {
    setLastPreview(preview);
    setApplied(new Set());
  }

  const mark = (key: string) => setApplied((s) => new Set(s).add(key));
  const isApplied = (key: string) => applied.has(key);

  const lineItems = preview.lineItems as Array<Record<string, unknown>> | undefined;
  const hazards = preview.hazards as
    | Array<{ hazard: string; whoMightBeHarmed: string; likelihood: string; severity: string; controls: string }>
    | undefined;
  const phases = preview.phases as Array<{ name: string; description?: string }> | undefined;
  const sections = preview.sections as Array<{ heading: string; body?: string }> | undefined;
  const assumptions = preview.assumptions as string[] | undefined;
  const exclusions = preview.exclusions as string[] | undefined;
  const suggestedEdits = preview.suggestedEdits as string[] | undefined;

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-800 dark:text-zinc-200">
          <Sparkles className="size-4 text-blue-600" aria-hidden /> AI suggestion
        </p>
        <button type="button" onClick={onClose} className="text-sm text-slate-500 dark:text-zinc-400 hover:text-slate-700">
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
              <span className="min-w-0">
                <span className="block text-slate-700 dark:text-zinc-300">{it.description as string}</span>
                {Array.isArray(it.attributes) && it.attributes.length > 0 ? (
                  <span className="mt-0.5 block text-xs text-slate-500 dark:text-zinc-400">
                    {(it.attributes as Array<{ label: string; value: string }>).map((a) => `${a.label}: ${a.value}`).join(" · ")}
                  </span>
                ) : null}
              </span>
              <span className="shrink-0 text-xs text-slate-500 dark:text-zinc-400">
                {(it.category as string)?.toLowerCase()} · qty {it.quantity as number}
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      {preview.scopeOfWork ? (
        <div className="mt-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">Scope of works</p>
          <p className="mt-1 text-sm text-slate-600 whitespace-pre-wrap">{preview.scopeOfWork as string}</p>
        </div>
      ) : null}
      {assumptions && assumptions.length > 0 ? (
        <PreviewList label="Assumptions" items={assumptions} />
      ) : null}
      {exclusions && exclusions.length > 0 ? (
        <PreviewList label="Exclusions" items={exclusions} />
      ) : null}

      {hazards && hazards.length > 0 ? (
        <div className="mt-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
            Risk assessment · {hazards.length} hazard{hazards.length === 1 ? "" : "s"}
          </p>
          <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">Review the controls before sending — this is not a substitute for a site-specific risk assessment.</p>
          <ul className="mt-2 space-y-3 rounded-lg border border-slate-200 p-3">
            {hazards.map((h, i) => (
              <li key={i} className="text-sm">
                <p className="font-medium text-slate-800 dark:text-zinc-200">{h.hazard}</p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">Affects: {h.whoMightBeHarmed}</p>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  Likelihood {h.likelihood.toLowerCase()} · Severity {h.severity.toLowerCase()}
                </p>
                <p className="mt-1 text-xs text-slate-600">Controls: {h.controls}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {phases && phases.length > 0 ? (
        <div className="mt-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">Programme</p>
          <ol className="mt-1 space-y-2">
            {phases.map((p, i) => (
              <li key={i} className="flex gap-2 text-sm">
                <span className="shrink-0 font-medium text-slate-500 dark:text-zinc-400">{i + 1}.</span>
                <span className="text-slate-600">
                  <span className="font-medium text-slate-800 dark:text-zinc-200">{p.name}</span>
                  {p.description ? <span className="block text-xs text-slate-500 dark:text-zinc-400">{p.description}</span> : null}
                </span>
              </li>
            ))}
          </ol>
        </div>
      ) : null}

      {sections && sections.length > 0 ? (
        <div className="mt-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">Method statement</p>
          <div className="mt-1 space-y-2">
            {sections.map((s, i) => (
              <div key={i} className="text-sm">
                <p className="font-medium text-slate-800 dark:text-zinc-200">{s.heading}</p>
                {s.body ? <p className="mt-0.5 whitespace-pre-wrap text-xs text-slate-600">{s.body}</p> : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {suggestedEdits && suggestedEdits.length > 0 ? (
        <PreviewList label="Suggested edits" items={suggestedEdits} />
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        {lineItems ? (
          <Button size="md" onClick={() => { onApply({ lineItems }); mark("items"); }} icon={isApplied("items") ? <Check className="size-4" aria-hidden /> : <ListPlus className="size-4" aria-hidden />} disabled={isApplied("items")}>
            {isApplied("items") ? "Added to quotation" : "Add line items"}
          </Button>
        ) : null}
        {preview.description && preview.title ? (
          <Button
            size="md"
            variant="secondary"
            onClick={() => { onPatch({ title: preview.title, description: preview.description }); mark("details"); }}
            icon={isApplied("details") ? <Check className="size-4" aria-hidden /> : <Check className="size-4" aria-hidden />}
            disabled={isApplied("details")}
          >
            {isApplied("details") ? "Applied to job details" : "Use as job details"}
          </Button>
        ) : null}
        {preview.description && !preview.title ? (
          <Button
            size="md"
            variant="secondary"
            onClick={() => { onPatch({ description: preview.description }); mark("description"); }}
            icon={isApplied("description") ? <Check className="size-4" aria-hidden /> : <Check className="size-4" aria-hidden />}
            disabled={isApplied("description")}
          >
            {isApplied("description") ? "Applied as description" : "Use description"}
          </Button>
        ) : null}
        {preview.scopeOfWork ? (
          <Button
            size="md"
            variant="secondary"
            onClick={() => {
              onPatch({
                scopeOfWork: preview.scopeOfWork,
                assumptionsJson: assumptions ? JSON.stringify(assumptions) : null,
                exclusionsJson: exclusions ? JSON.stringify(exclusions) : null,
              });
              mark("scope");
            }}
            icon={isApplied("scope") ? <Check className="size-4" aria-hidden /> : <Check className="size-4" aria-hidden />}
            disabled={isApplied("scope")}
          >
            {isApplied("scope") ? "Scope applied" : "Use scope"}
          </Button>
        ) : null}
        {hazards ? (
          <Button
            size="md"
            variant="secondary"
            onClick={() => { onPatch({ riskAssessmentJson: JSON.stringify(hazards) }); mark("risk"); }}
            icon={isApplied("risk") ? <Check className="size-4" aria-hidden /> : <Check className="size-4" aria-hidden />}
            disabled={isApplied("risk")}
          >
            {isApplied("risk") ? "Risk assessment applied" : "Use risk assessment"}
          </Button>
        ) : null}
        {phases ? (
          <Button
            size="md"
            variant="secondary"
            onClick={() => { onPatch({ scheduleJson: JSON.stringify(phases) }); mark("schedule"); }}
            icon={isApplied("schedule") ? <Check className="size-4" aria-hidden /> : <Check className="size-4" aria-hidden />}
            disabled={isApplied("schedule")}
          >
            {isApplied("schedule") ? "Programme applied" : "Use programme"}
          </Button>
        ) : null}
        {sections ? (
          <Button
            size="md"
            variant="secondary"
            onClick={() => { onPatch({ methodStatement: JSON.stringify(sections) }); mark("method"); }}
            icon={isApplied("method") ? <Check className="size-4" aria-hidden /> : <Check className="size-4" aria-hidden />}
            disabled={isApplied("method")}
          >
            {isApplied("method") ? "Method statement applied" : "Use method statement"}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function PreviewList({ label, items }: { label: string; items: string[] }) {
  return (
    <div className="mt-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">{label}</p>
      <ul className="mt-1 space-y-1">
        {items.map((it, i) => (
          <li key={i} className="flex gap-2 text-sm text-slate-600">
            <span className="shrink-0 text-slate-300">•</span>
            <span>{it}</span>
          </li>
        ))}
      </ul>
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
    attributes: Array.isArray(it.attributes)
      ? (it.attributes as Array<{ label?: unknown; value?: unknown }>)
          .filter((a) => a && typeof a.label === "string" && typeof a.value === "string")
          .map((a) => ({ label: a.label as string, value: a.value as string }))
      : [],
  };
}
