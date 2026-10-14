"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { AlertTriangle, ArrowLeft, ArrowRight, Check, Download, FileCheck2, Info, Loader2 } from "lucide-react";
import type { QuoteDto, LineItemDto } from "@/server/quotations";
import { useLiveBreakdown, calcConfigOf, BreakdownPanel } from "./breakdown";
import { ClientPicker, type PickableClient } from "./ClientPicker";
import { JobFields } from "./JobFields";
import { SpecFieldsEditor } from "./SpecFieldsEditor";
import { LineItemsEditor } from "./LineItemsEditor";
import { CostingPanel } from "./CostingPanel";
import { AiPanel } from "./AiPanel";
import { EmailSendPanel } from "./EmailSendPanel";
import { AttachmentsPanel } from "./AttachmentsPanel";
import { FloorPlanStep } from "./FloorPlanStep";
import { AiReviewBanner } from "@/components/ui/AiReviewBanner";
import { StatusBadge, UserAttribution } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { formatPenceAsGBP } from "@/lib/money";
import { toISODate } from "@/lib/format";
import { parseSpecFields } from "@/lib/spec";
import { clientApi, errorMessage } from "@/lib/client-api";
import { useToast } from "@/lib/use-toast";

type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";

const STEPS = [
  { key: "details", label: "Details" },
  { key: "floorplan", label: "Floor plan" },
  { key: "items", label: "Line items" },
  { key: "costing", label: "Costing" },
  { key: "ai", label: "AI assistant" },
  { key: "review", label: "Review" },
] as const;

export function QuoteEditor({ initial, initialClientId, isNewSession, priceFixPeriodDays = 30, priceFluctuationThresholdBp: _priceFluctuationThresholdBp = 500 }: { initial?: QuoteDto; initialClientId?: string; isNewSession?: boolean; priceFixPeriodDays?: number; priceFluctuationThresholdBp?: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const [quote, setQuote] = useState<QuoteDto | null>(initial ?? null);
  const [creating, setCreating] = useState(!initial);
  // New mode: while pathname is still /quotations/new the create→edit
  // router.replace() is in flight (see the createDraft effect below).
  const [navGraceOver, setNavGraceOver] = useState(false);
  // New quotes (created this session) enforce the mandatory details gate;
  // existing quotes opened from the list can navigate freely.
  // isNewSession is set by the edit page when the URL carries ?new=1
  // (set by the create→edit router.replace), so the gate survives the remount.
  const startedNew = useRef(!initial || isNewSession).current;
  const [step, setStep] = useState<number>(0);
  const [saveState, setSaveState] = useState<SaveState>(initial ? "idle" : "dirty");
  const [scopeCreepWarning, setScopeCreepWarning] = useState<string | null>(null);
  const [finalising, setFinalising] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);

  // Attachments — loaded separately from the autosave flow
  interface AttachmentItem { id: string; filename: string; contentType: string; sizeBytes: number; createdAt: string }
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const quoteId = quote?.id;

  // Material price fix period warning — computed from the quote's issuedAt date
  const priceFixWarning = useMemo(() => {
    const q = quote;
    if (!q?.issuedAt || q.status === "DRAFT" || q.status === "REJECTED") return null;
    const issued = new Date(q.issuedAt);
    const deadline = new Date(issued);
    deadline.setDate(deadline.getDate() + priceFixPeriodDays);
    const now = new Date();
    if (now <= deadline) {
      const daysLeft = Math.ceil((deadline.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
      if (daysLeft <= 7) {
        return `Material prices fixed for ${daysLeft} more day${daysLeft === 1 ? "" : "s"}. After ${deadline.toLocaleDateString("en-GB")}, costs may need revision.`;
      }
      return null;
    }
    const daysPast = Math.ceil((now.getTime() - deadline.getTime()) / (1000 * 60 * 60 * 24));
    return `Material prices are no longer fixed (expired ${daysPast} day${daysPast === 1 ? "" : "s"} ago). Supplier costs should be rechecked before sending.`;
  }, [quote, priceFixPeriodDays]);

  const loadAttachmentsRef = useRef(false);

  const loadAttachments = useCallback(async () => {
    if (!quoteId) return;
    try {
      const data = await clientApi<{ attachments: AttachmentItem[] }>(`/api/quotations/${quoteId}/attachments`);
      if (loadAttachmentsRef.current) return;
      setAttachments(data.attachments);
    } catch {
      // Silently ignore — attachments are non-critical
    }
  }, [quoteId]);

  useEffect(() => {
    loadAttachmentsRef.current = false;
    async function run() {
      await loadAttachments();
    }
    void run();
    return () => { loadAttachmentsRef.current = true; };
  }, [loadAttachments]);

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const quoteRef = useRef(quote);
  useEffect(() => {
    quoteRef.current = quote;
  });

  // When the server pushes a terminal-status update (e.g. after QuoteStatusActions
  // calls router.refresh()), clear any pending autosave timer.  The flushSave
  // guard also checks `initial` directly, so even if the timer fires before this
  // effect runs, the PATCH is suppressed.
  const prevStatusRef = useRef(initial?.status);
  useEffect(() => {
    const prev = prevStatusRef.current;
    const next = initial?.status;
    prevStatusRef.current = next;
    if (
      next && next !== prev &&
      (next === "EXPIRED" || next === "REJECTED" || next === "ARCHIVED")
    ) {
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
      setSaveState("idle");
    }
  }, [initial]);

  const saveToken = useRef(0);
  const lastStartDateRef = useRef<string | null>(initial?.startDate ?? null);

  const flushSave = useCallback(async (): Promise<boolean> => {
    const q = quoteRef.current;
    if (!q) return true;
    // Terminal-status quotations cannot be edited — the server returns 409.
    // Skip autosave to avoid repeated error toasts.
    // Check both local state AND the server-prop to catch the stale-state race:
    // router.refresh() pushes new initial props but useState doesn't reinitialize.
    if (
      q.status === "EXPIRED" || q.status === "REJECTED" || q.status === "ARCHIVED" ||
      initial?.status === "EXPIRED" || initial?.status === "REJECTED" || initial?.status === "ARCHIVED"
    ) {
      setSaveState("idle");
      return true;
    }
    setSaveState((s) => (s === "idle" || s === "dirty" ? "saving" : s));
    try {
      const data = await clientApi<{ quote: QuoteDto; scopeCreepWarning?: string }>(`/api/quotations/${q.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields: fieldsFromQuote(q), lineItems: q.lineItems }),
      });
      const token = saveToken.current;
      setQuote((cur) => {
        // An older in-flight save must not clobber edits made after it started.
        if (token !== saveToken.current) return cur;
        return cur ? mergeServerTotals(cur, data.quote) : cur;
      });
      if (token === saveToken.current) {
        setSaveState("saved");
        setScopeCreepWarning(data.scopeCreepWarning ?? null);
      }
      if (token === saveToken.current && data.quote.startDate !== lastStartDateRef.current) {
        lastStartDateRef.current = data.quote.startDate;
        router.refresh();
      }
      return true;
    } catch (e) {
      toast.error(errorMessage(e, "Could not save changes"));
      setSaveState("error");
      return false;
    }
  }, [toast, initial, router]);

  const scheduleSave = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flushSave(), 900);
  }, [flushSave]);

  const patch = useCallback(
    (updates: Record<string, unknown>) => {
      setQuote((q) => {
        if (!q) return q;
        // The server stores the spec sheet as a JSON string; keep the parsed
        // client-side array in sync so the spec editor is immediately editable.
        if (typeof updates.specJson === "string") {
          return { ...q, ...updates, specFields: parseSpecFields(updates.specJson) };
        }
        if (updates.specJson === null) {
          return { ...q, ...updates, specFields: [] };
        }
        return { ...q, ...updates };
      });
      setSaveState((s) => (s === "idle" || s === "saved" ? "dirty" : s));
      saveToken.current += 1;
      scheduleSave();
    },
    [scheduleSave],
  );

  const selectClient = useCallback(
    (c: PickableClient) =>
      patch({
        clientId: c.id,
        client: { id: c.id, name: c.name, companyName: c.companyName, email: c.email, phone: c.phone ?? null },
        siteAddressLine1: c.addressLine1 ?? null,
        siteAddressLine2: c.addressLine2 ?? null,
        siteCity: c.city ?? null,
        sitePostcode: c.postcode ?? null,
      }),
    [patch],
  );

  const clearClient = useCallback(() => patch({ clientId: null, client: null }), [patch]);

  const patchLineItems = useCallback((items: LineItemDto[]) => patch({ lineItems: items }), [patch]);

  // Create the draft on first mount (new mode), then navigate straight to the
  // draft's edit page. Until that navigation lands the editor stays on the
  // spinner (awaitingNavigation): rendering the editable form here would let
  // typing happen in state the route-segment remount then discards. The local
  // setQuote below is the fallback for when navigation is blocked (or mocked
  // in tests) — navGraceOver releases the spinner so the draft still shows
  // instead of an error UI.
  const createPromise = useRef<Promise<QuoteDto> | null>(null);
  const createDraft = useCallback(
    () =>
      clientApi<{ quote: QuoteDto }>("/api/quotations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: initialClientId ?? null }),
      })
        .then((d) => d.quote)
        .catch((e) => {
          createPromise.current = null;
          throw e;
        }),
    [initialClientId],
  );
  useEffect(() => {
    if (initial) return;
    let cancelled = false;
    // React 19 StrictMode double-mounts effects in dev; share one creation
    // promise so only a single draft is created and one navigation happens.
    if (!createPromise.current) {
      createPromise.current = createDraft();
    }
    (async () => {
      try {
        const pending = createPromise.current ?? (createPromise.current = createDraft());
        const quote = await pending;
        if (cancelled) return;
        // Render the draft locally too — if navigation is blocked (or mocked
        // in tests) the editor still shows the draft instead of an error UI.
        setQuote(quote);
        setSaveState("idle");
        router.replace(`/quotations/${quote.id}?new=1`);
      } catch (e) {
        if (cancelled) return;
        toast.error(errorMessage(e, "Could not start a quotation"));
        setSaveState("error");
      } finally {
        if (!cancelled) setCreating(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initial, router, createDraft, toast]);

  // Fallback for a create→edit navigation that never lands: release the
  // spinner after a generous grace period so the locally rendered draft
  // (setQuote above) becomes interactive instead of stranding the user.
  useEffect(() => {
    if (initial) return;
    const t = setTimeout(() => setNavGraceOver(true), 30_000);
    return () => clearTimeout(t);
  }, [initial]);

  // True only on the /quotations/new instance while the replace to the edit
  // page is still pending — no point rendering an editor whose state the
  // imminent remount would throw away.
  const awaitingNavigation =
    !initial && quote !== null && !navGraceOver && pathname === "/quotations/new";

  // Unsaved-changes guard. Reads the latest quote/saveState directly; the
  // listener re-registers whenever saveState changes.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (quoteRef.current && saveState === "dirty") {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saveState]);

  // calcConfigOf reads only the costing fields listed in the deps array, so the
  // config reference stays stable while the user types elsewhere in the editor.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const calcConfig = useMemo(() => (quote ? calcConfigOf(quote) : emptyConfig(initial)), [
    quote?.vatRateBp,
    quote?.labourMarkupBp,
    quote?.materialMarkupBp,
    quote?.overheadPctBp,
    quote?.profitPctBp,
    quote?.contingencyPctBp,
    quote?.discountType,
    quote?.discountValueBp,
    initial,
  ]);

  const breakdown = useLiveBreakdown(
    quote?.lineItems ?? [],
    calcConfig,
  );

  const stepLabel = (i: number) => STEPS[i]?.label ?? "";
  const canContinue = quote !== null;
  const clientReady = Boolean(quote?.client);
  const confirmedItems = (quote?.lineItems ?? []).filter((it) => it.isConfirmed);
  const itemsReady = confirmedItems.length > 0;
  const titleReady = Boolean(quote?.title?.trim());
  const finaliseReady = clientReady && titleReady && itemsReady;
  const missingForFinalise = [
    !clientReady && "a client",
    !titleReady && "a job title",
    !itemsReady && "at least one confirmed line item",
  ].filter(Boolean) as string[];

  const missingDetails = (() => {
    if (!quote) return [] as string[];
    const required: Array<[keyof QuoteDto, string]> = [
      ["title", "Job title"],
      ["description", "Job description"],
      ["siteAddressLine1", "Site address line 1"],
      ["siteCity", "Site city"],
      ["sitePostcode", "Site postcode"],
      ["siteContact", "Site contact"],
      ["startDate", "Estimated start date"],
      ["completionDate", "Estimated completion date"],
      ["numWorkers", "Number of workers"],
      ["estimatedManHours", "Estimated man-hours"],
      ["workingHours", "Working hours"],
      ["scheduleNotes", "Work schedule notes"],
    ];
    return required
      .filter(([k]) => {
        const v = quote[k];
        return v === null || v === undefined || v === "";
      })
      .map(([, label]) => label);
  })();

  const goToStep = (i: number) => {
    if (startedNew && i > step && step === 0 && missingDetails.length > 0) {
      setDetailsError(`Complete these required fields before continuing: ${missingDetails.join(", ")}.`);
      return;
    }
    setDetailsError(null);
    setStep(i);
  };

  async function finalise() {
    if (!quote) return;
    setFinalising(true);
    try {
      const saved = await flushSave();
      if (!saved) throw new Error("Could not save changes — check your connection and try again.");
      const q = quoteRef.current;
      if (!q) throw new Error("Could not save changes");
      const data = await clientApi<{ revision: number }>(`/api/quotations/${q.id}/revisions`, { method: "POST" });
      setSaveState("idle");
      toast.success(`Quotation finalised — revision ${data.revision} locked in.`);
    } catch (e) {
      toast.error(errorMessage(e, "Could not finalise the quotation"));
      setSaveState("error");
    } finally {
      setFinalising(false);
    }
  }

  async function markAiReviewed() {
    const q = quoteRef.current;
    if (!q) return;
    try {
      // Ensure any pending AI-flag autosave lands first, then clear it server-side.
      const saved = await flushSave();
      if (!saved) return;
      await clientApi<{ quote: QuoteDto }>(`/api/quotations/${q.id}/review-ai`, { method: "POST" });
      setQuote((cur) => (cur ? { ...cur, aiWarningsJson: null } : cur));
    } catch (e) {
      toast.error(errorMessage(e, "Could not mark AI content as reviewed"));
    }
  }

  if (!quote || awaitingNavigation) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
        {creating || awaitingNavigation ? (
          <>
            <Loader2 className="size-8 animate-spin text-slate-500 dark:text-zinc-400" aria-hidden />
            <p className="text-sm text-slate-500 dark:text-zinc-400">Preparing your quotation…</p>
          </>
        ) : (
          <>
            <AlertTriangle className="size-8 text-red-500" aria-hidden />
            <p className="max-w-sm text-sm text-slate-600">Something went wrong.</p>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <EditorHeader quote={quote} saveState={saveState} />

      {scopeCreepWarning ? (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-700">
          <AlertTriangle className="size-4 shrink-0 mt-0.5" aria-hidden />
          <p>{scopeCreepWarning}</p>
        </div>
      ) : null}
      {priceFixWarning ? (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-700">
          <AlertTriangle className="size-4 shrink-0 mt-0.5" aria-hidden />
          <p>{priceFixWarning}</p>
        </div>
      ) : null}

      <nav className="flex gap-1 overflow-x-auto pb-1" aria-label="Quotation steps">
        {STEPS.map((s, i) => (
          <button
            key={s.key}
            type="button"
            onClick={() => goToStep(i)}
            aria-current={i === step ? "step" : undefined}
            className={cn(
              "flex min-h-11 items-center whitespace-nowrap rounded-full px-3 py-2 text-sm font-medium transition-colors",
              i === step ? "bg-primary-700 text-white" : "text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800",
            )}
          >
            {i + 1}. {s.label}
          </button>
        ))}
      </nav>

      <div className="sticky top-16 z-20 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-sm backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/95">
        <div className="flex items-center justify-between gap-3">
          <div className="text-xs text-slate-500 dark:text-zinc-400">
            Step {step + 1} of {STEPS.length} · {confirmedItems.length} confirmed item{confirmedItems.length === 1 ? "" : "s"}
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-xs text-slate-500 dark:text-zinc-400">Total</span>
            <span className="text-lg font-semibold text-slate-900 dark:text-zinc-100">{formatPenceAsGBP(breakdown.grandTotalPence)}</span>
          </div>
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800">
          <div
            className="h-1 rounded-full bg-primary-600 transition-all"
            style={{ width: `${((step + 1) / STEPS.length) * 100}%` }}
          />
        </div>
      </div>

      <div className="space-y-6">
        {step === 0 && (
          <section className="space-y-6" data-step="details">
            {detailsError ? (
              <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                {detailsError}
              </p>
            ) : null}
            <div>
              <SectionLabel>Client</SectionLabel>
              <div className="mt-2">
                <ClientPicker
                  value={quote.client}
                  onSelect={selectClient}
                  onClear={clearClient}
                />
              </div>
            </div>
            <div>
              <SectionLabel>Job details</SectionLabel>
              <div className="mt-2">
                <JobFields quote={quote} onPatch={patch} />
              </div>
            </div>
            <div>
              <SectionLabel>Trade spec sheet</SectionLabel>
              <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
                Pick a trade and let AI draft the measurements that matter for this job (e.g. roof area, circuits, rooms).
                These are notes to guide pricing — they never change the totals.
              </p>
              <div className="mt-2">
                <SpecFieldsEditor quote={quote} onPatch={patch} />
              </div>
            </div>
            {quote.id ? (
              <div>
                <SectionLabel>Site photos</SectionLabel>
                <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
                  Attach photos from the site visit (e.g. existing conditions, floor plans, access points).
                </p>
                <div className="mt-2">
                  <AttachmentsPanel quoteId={quote.id} attachments={attachments} onChange={() => void loadAttachments()} />
                </div>
              </div>
            ) : null}
          </section>
        )}

        {step === 1 && quote.id && (
          <section data-step="floorplan">
            <FloorPlanStep
              quotationId={quote.id}
              onLineItemsGenerated={(items) => {
                const existing = quote.lineItems;
                const newItems: LineItemDto[] = items.map((item, i) => ({
                  id: `floorplan-${Date.now()}-${i}`,
                  category: (item.category as LineItemDto["category"]) ?? "MATERIALS",
                  description: item.description,
                  quantity: item.quantity,
                  unit: item.unit,
                  unitCostPence: item.unitCostPence,
                  labourHours: item.labourHours,
                  labourRatePencePerHour: item.labourRatePencePerHour,
                  markupBp: null,
                  sortOrder: existing.length + i,
                  isManual: false,
                  isAiSuggested: true,
                  isConfirmed: false,
                  subtotalPence: null,
                  totalPence: null,
                  attributes: (item.attributes ?? []).map((a) => ({ label: a.label, value: a.value })),
                }));
                patchLineItems([...existing, ...newItems]);
                setStep(2);
              }}
            />
          </section>
        )}

        {step === 2 && (
          <section data-step="items">
            <SectionLabel>Line items</SectionLabel>
            <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
              Add materials, labour and other costs. Labour is charged at hours × rate; everything else at quantity × unit cost.
            </p>
            <div className="mt-3">
              <LineItemsEditor items={quote.lineItems} onChange={patchLineItems} />
            </div>
          </section>
        )}

        {step === 3 && (
          <section data-step="costing">
            <SectionLabel>Markups & pricing</SectionLabel>
            <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">Totals recompute automatically. All values are applied in pence/basis points.</p>
            <div className="mt-3">
              <CostingPanel quote={quote} onPatch={patch} />
            </div>
          </section>
        )}

        {step === 4 && (
          <section data-step="ai">
            <SectionLabel>AI assistant</SectionLabel>
            <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">Use AI to draft content for this quotation. You review and confirm everything before it counts.</p>
            <div className="mt-3">
              <AiPanel quote={quote} onPatch={patch} />
            </div>
          </section>
        )}

        {step === 5 && (
          <section data-step="review" className="space-y-6">
            <div>
              <SectionLabel>Ready to finalise?</SectionLabel>
              <ul className="mt-2 space-y-1.5 text-sm">
                <CheckRow ok={clientReady} label="Client selected" />
                <CheckRow ok={titleReady} label="Job title set" />
                <CheckRow ok={itemsReady} label="At least one confirmed line item" />
              </ul>
            </div>
            <BreakdownPanel breakdown={breakdown} />
            <AiReviewBanner warningsJson={quote.aiWarningsJson} onReview={markAiReviewed} />
            <EmailSendPanel quote={quote} aiPending={Boolean(quote.aiWarningsJson)} />
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Finalising locks the current revision. Editing after finalising creates a new revision.
              </p>
              {!finaliseReady ? (
                <p className="text-xs font-medium text-amber-700 dark:text-amber-400" data-testid="finalise-reason">
                  To finalise, add: {missingForFinalise.join(", ")}.
                </p>
              ) : null}
              <Button
                onClick={() => void finalise()}
                loading={finalising}
                loadingLabel="Finalising…"
                disabled={!finaliseReady}
                icon={<FileCheck2 className="size-4" aria-hidden />}
              >
                Finalise quotation
              </Button>
              <Button variant="secondary" onClick={() => window.open(`/api/quotations/${quote.id}/pdf`, "_blank", "noopener,noreferrer")} icon={<Download className="size-4" aria-hidden />}>
                Download PDF
              </Button>
            </div>
          </section>
        )}
      </div>

      <div className="flex items-center justify-between border-t border-slate-200 pt-4">
        <Button variant="ghost" disabled={step === 0} onClick={() => setStep((s) => s - 1)} icon={<ArrowLeft className="size-4" aria-hidden />}>
          Back
        </Button>
        {step < STEPS.length - 1 ? (
          <Button disabled={!canContinue} onClick={() => goToStep(step + 1)} icon={<ArrowRight className="size-4" aria-hidden />}>
            Continue
          </Button>
        ) : (
          <span className="text-xs text-slate-500 dark:text-zinc-400">{stepLabel(step)}</span>
        )}
      </div>
    </div>
  );
}

function EditorHeader({ quote, saveState }: { quote: QuoteDto; saveState: SaveState }) {
  const saveCopy: Record<SaveState, { text: string; className: string }> = {
    idle: { text: "", className: "" },
    dirty: { text: "Unsaved changes", className: "text-amber-700 dark:text-amber-400" },
    saving: { text: "Saving…", className: "text-slate-500 dark:text-zinc-400" },
    saved: { text: "All changes saved", className: "text-green-700 dark:text-green-400" },
    error: { text: "Save failed", className: "text-red-600 dark:text-red-400" },
  };
  const s = saveCopy[saveState];
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-lg font-semibold text-slate-900">{quote.title || "Untitled quotation"}</h1>
          <StatusBadge status={quote.status} />
        </div>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-zinc-400">
          {quote.quoteNumber} · Revision {quote.revision}
        </p>
        <UserAttribution
          createdBy={quote.createdBy}
          updatedBy={quote.updatedByUser}
          createdAt={quote.createdAt}
          updatedAt={quote.updatedAt}
        />
      </div>
      {s.text ? (
        <p className={cn("flex items-center gap-1.5 text-xs font-medium", s.className)}>
          {saveState === "saving" ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Info className="size-3.5" aria-hidden />}
          {s.text}
        </p>
      ) : null}
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">{children}</h2>;
}

function CheckRow({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className="flex items-center gap-2">
      {ok ? <Check className="size-4 text-green-700 dark:text-green-400" aria-hidden /> : <AlertTriangle className="size-4 text-amber-500" aria-hidden />}
      <span className={ok ? "text-slate-700 dark:text-zinc-300" : "text-slate-500 dark:text-zinc-400"}>{label}</span>
    </li>
  );
}

function emptyConfig(initial?: QuoteDto) {
  return {
    vatRateBp: initial?.vatRateBp ?? 2000,
    labourMarkupBp: initial?.labourMarkupBp ?? 0,
    materialMarkupBp: initial?.materialMarkupBp ?? 0,
    overheadPctBp: initial?.overheadPctBp ?? 0,
    profitPctBp: initial?.profitPctBp ?? 0,
    contingencyPctBp: initial?.contingencyPctBp ?? 0,
    discountType: initial?.discountType ?? "PERCENT",
    discountValueBp: initial?.discountValueBp ?? 0,
  } as const;
}

function fieldsFromQuote(q: QuoteDto) {
  return {
    clientId: q.clientId,
    title: q.title,
    description: q.description,
    tradeType: q.tradeType,
    specJson: q.specFields.length > 0 ? JSON.stringify(q.specFields) : null,
    siteAddressLine1: q.siteAddressLine1,
    siteAddressLine2: q.siteAddressLine2,
    siteCity: q.siteCity,
    sitePostcode: q.sitePostcode,
    siteContact: q.siteContact,
    startDate: q.startDate ? toISODate(new Date(q.startDate)) : null,
    completionDate: q.completionDate ? toISODate(new Date(q.completionDate)) : null,
    numWorkers: q.numWorkers,
    estimatedManHours: q.estimatedManHours,
    workingHours: q.workingHours,
    scheduleNotes: q.scheduleNotes,
    vatRateBp: q.vatRateBp,
    labourMarkupBp: q.labourMarkupBp,
    materialMarkupBp: q.materialMarkupBp,
    overheadPctBp: q.overheadPctBp,
    profitPctBp: q.profitPctBp,
    contingencyPctBp: q.contingencyPctBp,
    discountType: q.discountType,
    discountValueBp: q.discountValueBp,
    paymentTerms: q.paymentTerms,
    validityDays: q.validityDays,
    scopeOfWork: q.scopeOfWork,
    methodStatement: q.methodStatement,
    scheduleJson: q.scheduleJson,
    riskAssessmentJson: q.riskAssessmentJson,
    assumptionsJson: q.assumptionsJson,
    exclusionsJson: q.exclusionsJson,
    aiWarningsJson: q.aiWarningsJson,
  };
}

function mergeServerTotals(cur: QuoteDto, server: QuoteDto): QuoteDto {
  return {
    ...cur,
    labourSubtotalPence: server.labourSubtotalPence,
    materialSubtotalPence: server.materialSubtotalPence,
    equipmentSubtotalPence: server.equipmentSubtotalPence,
    subcontractorSubtotalPence: server.subcontractorSubtotalPence,
    travelSubtotalPence: server.travelSubtotalPence,
    disposalSubtotalPence: server.disposalSubtotalPence,
    otherSubtotalPence: server.otherSubtotalPence,
    markupTotalPence: server.markupTotalPence,
    overheadPence: server.overheadPence,
    contingencyPence: server.contingencyPence,
    discountPence: server.discountPence,
    netSubtotalPence: server.netSubtotalPence,
    vatAmountPence: server.vatAmountPence,
    grandTotalPence: server.grandTotalPence,
    estimatedProfitPence: server.estimatedProfitPence,
    estimateProfitMarginBp: server.estimateProfitMarginBp,
    isComputed: server.isComputed,
    validUntil: server.validUntil,
    client: server.client,
    tradeType: server.tradeType,
    specFields: server.specFields,
  };
}
