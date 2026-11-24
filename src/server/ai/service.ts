import "server-only";

import { z } from "zod";
import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { chatCompletion } from "@/server/ai/provider";
import { AI_SCHEMAS, type AiAction, type AiOutput } from "@/server/ai/schemas";
import { env, isAiConfigured } from "@/lib/env";
import { parseSpecFields } from "@/lib/spec";
import { formatPenceAsGBP } from "@/lib/money";
import { writeAudit } from "@/server/audit";
import type { AiGenerationType } from "@prisma/client";
import { hasConfiguredProviders, getProviderChain } from "@/server/ai/providers";

/**
 * AI service — prompt building, JSON extraction, Zod validation, audit trail.
 *
 * Guarantees:
 *  - AI output is never applied to a quotation without owner confirmation.
 *  - Every response is validated against a strict Zod schema; failures become
 *    VALIDATION_ERROR records and never reach the UI as "success".
 *  - Every call is recorded on the AiGeneration table for audit + cost tracking.
 */

/** Model name recorded for deterministic, keyless offline generations. */
export const OFFLINE_MODEL = "offline-starter";

const ACTION_TO_TYPE: Record<AiAction, AiGenerationType> = {
  generateQuote: "GENERATE_QUOTE",
  suggestLineItems: "SUGGEST_LINE_ITEMS",
  improveDescription: "IMPROVE_DESCRIPTION",
  draftScope: "DRAFT_SCOPE",
  draftSchedule: "DRAFT_SCHEDULE",
  draftMethodStatement: "DRAFT_METHOD_STATEMENT",
  draftRiskAssessment: "DRAFT_RISK_ASSESSMENT",
  draftSpec: "DRAFT_SPEC",
  draftInvoice: "DRAFT_INVOICE",
  draftChaser: "DRAFT_CHASER",
  summarizeReceivables: "SUMMARIZE_RECEIVABLES",
  generateChecklist: "GENERATE_CHECKLIST",
};

export function aiTypeForAction(action: AiAction): AiGenerationType {
  return ACTION_TO_TYPE[action];
}

/**
 * Permission required for each AI action (§15 AI-04).
 *
 * The route previously required `quotation:create` for every action, which
 * under-gated invoice-flavoured work: a member could draft a payment chaser
 * (recipient, amounts, due dates) holding only quotation permissions.
 * Invoice-reading actions now require `invoice:read` instead — a permission
 * every non-owner role already holds, so no existing role is locked out.
 */
const ACTION_TO_PERMISSION: Record<AiAction, string> = {
  generateQuote: "quotation:create",
  suggestLineItems: "quotation:create",
  improveDescription: "quotation:create",
  draftScope: "quotation:create",
  draftSchedule: "quotation:create",
  draftMethodStatement: "quotation:create",
  draftRiskAssessment: "quotation:create",
  draftSpec: "quotation:create",
  draftInvoice: "invoice:read",
  draftChaser: "invoice:read",
  summarizeReceivables: "invoice:read",
  generateChecklist: "job:update",
};

export function aiPermissionForAction(action: AiAction): string {
  return ACTION_TO_PERMISSION[action];
}

const TYPE_LABEL: Record<AiAction, string> = {
  generateQuote: "a quotation",
  suggestLineItems: "line items",
  improveDescription: "an improved description",
  draftScope: "a scope of works",
  draftSchedule: "a schedule",
  draftMethodStatement: "a method statement",
  draftRiskAssessment: "a risk assessment",
  draftSpec: "a trade-specific spec sheet",
  draftInvoice: "a draft invoice",
  draftChaser: "a payment chaser email",
  summarizeReceivables: "a receivables summary",
  generateChecklist: "a job checklist draft",
};

const SYSTEM_PROMPT = `You are a quotation assistant for UK trade businesses (electricians, plumbers, builders, etc).
You draft professional, safe, UK-compliant content for customer quotations.
Rules:
- Only respond with valid JSON. No markdown, no commentary.
- Use UK English and UK units (m, m², £).
- Labour is listed as hours and an hourly rate (GBP pence). Materials as quantity and unit cost.
- Always flag anything that needs professional judgement with a "note" field.
- Risk assessments must follow UK HSE hierarchy of control principles.
- Never invent company details, licence numbers or personal data.
- Spec sheets are the trade-specific measurements/quantities that drive a quote (e.g. a roofer: roof area in m², pitch, tiles, scaffold, waste; a cleaner: rooms, frequency, labour hours, consumables; an electrician: circuits, points, cable length, testing & certification). Keep fields to the measurements that matter for the trade and pre-fill values only when the description supports them. Fields are informational, never prices.`;

/** A quote job brief assembled from the quotation so far. */
export interface QuoteBrief {
  title?: string;
  description?: string;
  siteAddress?: string;
  clientName?: string;
  tradeType?: string;
  specFields?: Array<{ key: string; label: string; value?: string | number | boolean | null }>;
  lineItems?: Array<{ description: string; category: string; quantity: number; unit: string; unitCostPence?: number | null }>;
}

/** Build a job brief from a quotation row. */
export function briefFromQuote(quote: {
  title: string | null;
  description: string | null;
  tradeType?: string | null;
  specJson?: string | null;
  siteAddressLine1: string | null;
  siteCity: string | null;
  client?: { name: string | null; companyName: string | null } | null;
  lineItems?: Array<{
    description: string;
    category: string;
    quantity: number;
    unit: string;
    unitCostPence: bigint | number | null;
  }> | null;
}): QuoteBrief {
  return {
    title: quote.title ?? undefined,
    description: quote.description || undefined,
    tradeType: quote.tradeType ?? undefined,
    specFields: parseSpecFields(quote.specJson).map((f) => ({ key: f.key, label: f.label, value: f.value ?? null })),
    siteAddress: [quote.siteAddressLine1, quote.siteCity].filter(Boolean).join(", ") || undefined,
    clientName: quote.client?.name || quote.client?.companyName || undefined,
    lineItems:
      quote.lineItems?.map((li) => ({
        description: li.description,
        category: li.category,
        quantity: li.quantity,
        unit: li.unit,
        unitCostPence: li.unitCostPence === null || li.unitCostPence === undefined ? undefined : Number(li.unitCostPence),
      })) ?? undefined,
  };
}

/** Prompt a model and return strictly-validated structured output. */
export async function runAiAction<A extends AiAction>(
  action: A,
  brief: QuoteBrief,
  input: Record<string, unknown>,
): Promise<{ output: AiOutput<A>; raw: string }> {
  if (!isAiConfigured()) {
    throw new ApiError(
      "AI is not configured. For free local AI, set OPENAI_BASE_URL to your local Ollama endpoint and OPENAI_API_KEY to a placeholder. Alternatively set AI_PROVIDERS or OLLAMA_API_KEY for a hosted provider.",
      503,
    );
  }

  const schema = AI_SCHEMAS[action];
  const prompt = buildPrompt(action, brief, input);

  const raw = await chatCompletion({
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: prompt },
    ],
    responseFormat: "json_object",
    temperature: 0.3,
    maxTokens: 1800,
  });

  const parsed = parseJsonObject(raw);
  const result = schema.safeParse(parsed);
  if (!result.success) {
    throw new AiValidationError(result.error);
  }
  return { output: result.data as AiOutput<A>, raw };
}

/** Strict JSON extraction — strips code fences / prose if the model wraps them. */
function parseJsonObject(raw: string): unknown {
  let text = raw.trim();
  // Strip ```json ... ``` fences.
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced) text = fenced[1].trim();
  // First { ... last } — resilient to leading/trailing prose.
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start >= 0 && end > start) text = text.slice(start, end + 1);
  try {
    return JSON.parse(text);
  } catch {
    throw new AiValidationError(new z.ZodError([]), "Response was not valid JSON.");
  }
}

/** Sanitise any free-text fields that could be prompt-injected via client data. */
export function sanitiseUserText(value: string, maxLen = 4000): string {
  return value
    .replace(/\u0000/g, "")
    .slice(0, maxLen)
    .replace(/[\r\n]+/g, " ");
}

/**
 * Recursively bound untrusted client `input` so a huge payload can neither blow
 * up the prompt nor bloat AiGeneration.prompt rows. Applied before the input is
 * sent to the model or persisted.
 */
export function truncateInputValue(value: unknown, depth = 0): unknown {
  if (depth > 3) return undefined;
  if (typeof value === "string") return value.slice(0, 4000);
  if (Array.isArray(value)) return value.slice(0, 100).map((v) => truncateInputValue(v, depth + 1));
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k.length > 60) continue;
      out[k] = truncateInputValue(v, depth + 1);
    }
    return out;
  }
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "boolean") return value;
  return undefined;
}

export function sanitiseBrief(brief: QuoteBrief): QuoteBrief {
  const copy: QuoteBrief = {
    title: brief.title ? sanitiseUserText(brief.title) : undefined,
    description: brief.description ? sanitiseUserText(brief.description) : undefined,
    siteAddress: brief.siteAddress ? sanitiseUserText(brief.siteAddress) : undefined,
    clientName: brief.clientName ? sanitiseUserText(brief.clientName) : undefined,
    tradeType: brief.tradeType ? sanitiseUserText(brief.tradeType, 120) : undefined,
    specFields: brief.specFields?.map((f) => ({
      key: sanitiseUserText(f.key, 60),
      label: sanitiseUserText(f.label, 120),
      value: typeof f.value === "string" ? sanitiseUserText(f.value, 120) : f.value,
    })),
    lineItems: brief.lineItems?.map((li) => ({
      ...li,
      description: sanitiseUserText(li.description),
    })),
  };
  return copy;
}

export class AiValidationError extends Error {
  readonly zodError?: z.ZodError;
  constructor(zodError?: z.ZodError, message = "AI response failed validation.") {
    super(message);
    this.name = "AiValidationError";
    this.zodError = zodError;
  }
}

/** Persist an AI attempt for audit/cost tracking. Never throws. */
export async function recordAiGeneration(input: {
  businessId: string;
  quotationId?: string | null;
  invoiceId?: string | null;
  userId: string;
  type: AiGenerationType;
  model?: string | null;
  prompt: string;
  rawResponse?: string | null;
  validated?: string | null;
  status: "SUCCESS" | "VALIDATION_ERROR" | "MODEL_ERROR" | "CLIENT_ERROR";
  errorCode?: string | null;
}): Promise<void> {
  try {
    await db.aiGeneration.create({ data: input });
  } catch {
    // Auditing must never break the primary flow.
  }
}

// ---------------------------------------------------------------------------
// Cost controls (§15 AI-02): per-tenant + per-user daily budgets
// ---------------------------------------------------------------------------

/** Start of the current UTC day — the quota window. */
function utcStartOfToday(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/**
 * Count today's provider-backed generations for one scope (business or user).
 *
 * Offline generations (`model = "offline-starter"`) are deterministic and
 * free, so they never count. Rows with `errorCode = "fallback_offline"` DO
 * count: a real provider attempt was made before falling back.
 */
async function aiDailyUsage(scope: { businessId?: string; userId?: string }): Promise<number> {
  return db.aiGeneration.count({
    where: {
      ...scope,
      createdAt: { gte: utcStartOfToday() },
      OR: [
        { model: { not: OFFLINE_MODEL } },
        { errorCode: "fallback_offline" },
      ],
    },
  });
}

/** Shared 429 + audit behaviour for either daily budget. */
async function enforceDailyLimit(
  scope: "business" | "user",
  used: number,
  limit: number,
  ctx: { businessId: string; userId?: string; ip?: string | null },
): Promise<void> {
  if (used < limit) return;

  await writeAudit({
    action: "ai.quota_exceeded",
    businessId: ctx.businessId,
    userId: ctx.userId ?? null,
    ip: ctx.ip ?? null,
    metadata: { scope, used, limit },
  });
  throw new ApiError(
    scope === "user"
      ? `Daily AI limit reached for this user (${limit} provider-backed generations per day). Try again after midnight UTC, or use offline mode.`
      : `Daily AI limit reached (${limit} provider-backed generations per day). Try again after midnight UTC, or use offline mode.`,
    429,
  );
}

/**
 * Enforce both daily AI budgets (threat model T12 → §15).
 *
 * 1. `AI_DAILY_LIMIT` — provider-backed generations per business, per UTC day.
 * 2. `AI_USER_DAILY_LIMIT` — the same generations per signed-in user, across
 *    every business that user belongs to. It is skipped only when no userId is
 *    supplied (e.g. a system-triggered OCR retry).
 *
 * Throws 429 (and writes an `ai.quota_exceeded` audit row with a `scope`
 * metadata field) at the first limit reached. Callers must only invoke this on
 * the online path — offline/privacy-mode runs are free.
 */
export async function assertAiDailyQuota(
  businessId: string,
  opts: { userId?: string; ip?: string | null } = {},
): Promise<void> {
  const ctx = { businessId, userId: opts.userId, ip: opts.ip };

  await enforceDailyLimit("business", await aiDailyUsage({ businessId }), env.aiDailyLimit, ctx);
  if (!opts.userId) return;
  await enforceDailyLimit("user", await aiDailyUsage({ userId: opts.userId }), env.aiUserDailyLimit, ctx);
}

/**
 * Storage-limitation sweep for AI prompt/output payloads (§15 AI-05).
 *
 * AiGeneration rows are kept forever for cost/audit reporting, but the
 * business content inside them (prompt, rawResponse, validated) is not needed
 * past `olderThanDays` — blank it while retaining type/status/model/errorCode.
 * Idempotent; `dryRun` reports the row count without writing.
 */
export async function purgeAiGenerationPrompts(
  olderThanDays = 365,
  opts: { dryRun?: boolean } = {},
): Promise<{ rows: number }> {
  const cutoff = new Date(Date.now() - olderThanDays * 86_400_000);
  const where = { createdAt: { lt: cutoff } };

  if (opts.dryRun) {
    return { rows: await db.aiGeneration.count({ where }) };
  }

  const res = await db.aiGeneration.updateMany({
    where: { ...where, prompt: { not: "" } },
    data: { prompt: "", rawResponse: null, validated: null },
  });
  return { rows: res.count };
}

// ---------------------------------------------------------------------------
// Prompt construction
// ---------------------------------------------------------------------------

function buildPrompt(action: AiAction, brief: QuoteBrief, input: Record<string, unknown>): string {
  const context = [
    brief.title ? `Job title: ${brief.title}` : null,
    brief.description ? `Job description: ${brief.description}` : null,
    brief.tradeType ? `Trade: ${brief.tradeType}` : null,
    brief.specFields && brief.specFields.length > 0
      ? `Spec sheet:\n${brief.specFields.map((f) => `- ${f.label}: ${f.value ?? "—"}`).join("\n")}`
      : null,
    brief.siteAddress ? `Site address: ${brief.siteAddress}` : null,
    brief.clientName ? `Client: ${brief.clientName}` : null,
    brief.lineItems && brief.lineItems.length > 0
      ? `Existing line items:\n${brief.lineItems
          .map((li) => `- [${li.category}] ${li.description} (qty ${li.quantity} ${li.unit || "unit"})${li.unitCostPence != null ? ` @ ${li.unitCostPence}p` : ""}`)
          .join("\n")}`
      : null,
    input.instructions ? `Additional instructions: ${sanitiseUserText(String(input.instructions))}` : null,
    input.tradeType ? `Requested trade: ${sanitiseUserText(String(input.tradeType), 120)}` : null,
    action === "summarizeReceivables" && input.outstandingPence != null
      ? `Receivables: total outstanding ${String(input.outstandingPence)}p, ${String(input.overdueCount ?? 0)} overdue totalling ${String(input.overduePence ?? 0)}p. Overdue invoices: ${Array.isArray(input.overdueInvoices)
          ? (input.overdueInvoices as Array<{ invoiceNumber?: unknown; outstandingPence?: unknown; daysLate?: unknown }>)
              .slice(0, 5)
              .map((o) => `${String(o.invoiceNumber ?? "")} ${String(o.outstandingPence ?? 0)}p${o.daysLate != null ? ` (${String(o.daysLate)} days late)` : ""}`)
              .join(", ")
          : "none"}`
      : null,
    action === "draftChaser" && input.invoiceNumber
      ? [
          `Invoice: ${sanitiseUserText(String(input.invoiceNumber), 60)}`,
          typeof input.outstandingPence === "number"
            ? `Amount outstanding: ${formatPenceAsGBP(input.outstandingPence)}`
            : null,
          input.dueDate ? `Due date: ${sanitiseUserText(String(input.dueDate), 40)}` : null,
          typeof input.daysLate === "number" ? `Days late: ${Math.max(Number(input.daysLate), 0)}` : null,
          input.clientName ? `Client: ${sanitiseUserText(String(input.clientName), 120)}` : null,
          `Client type: ${
            input.clientIsBusiness === true
              ? "business (B2B) — statutory interest under the Late Payment of Commercial Debts (Interest) Act 1998 may be referenced"
              : "consumer (B2C) — must NOT reference statutory interest or the Late Payment Act"
          }`,
          input.businessName ? `Sender business: ${sanitiseUserText(String(input.businessName), 120)}` : null,
          input.businessPhone ? `Sender phone: ${sanitiseUserText(String(input.businessPhone), 60)}` : null,
          input.businessEmail ? `Sender email: ${sanitiseUserText(String(input.businessEmail), 200)}` : null,
        ]
          .filter(Boolean)
          .join("\n")
      : null,
  ]
    .filter(Boolean)
    .join("\n");

  const actionRules =
    action === "draftChaser"
      ? " Use ONLY the facts above. Never invent invoice numbers, amounts, dates, names, phone numbers or email addresses, and never leave placeholders like [Customer Name]. If a fact is missing, omit it."
      : "";

  return `${context ? `CONTEXT:\n${context}\n\n` : ""}TASK: generate ${TYPE_LABEL[action]}.${actionRules}\nOUTPUT MUST BE A SINGLE JSON OBJECT matching this exact schema:\n${describeSchema(AI_SCHEMAS[action])}`;
}

/** Render a Zod schema as a compact human-readable description for the prompt. */
function describeSchema(schema: z.ZodTypeAny): string {
  const seen = new Set<z.ZodTypeAny>();
  return describe(schema);

  function inner(s: z.ZodTypeAny): z.ZodTypeAny {
    return (s._def as { innerType?: z.ZodTypeAny }).innerType ?? s;
  }

  function describe(s: z.ZodTypeAny): string {
    if (s instanceof z.ZodObject) {
      if (seen.has(s)) return "{ ... }";
      seen.add(s);
      const entries = Object.entries(s.shape).map(([k, v]) => `${k}: ${describe(v as z.ZodTypeAny)}`);
      seen.delete(s);
      return `{ ${entries.join(", ")} }`;
    }
    if (s instanceof z.ZodArray) return `[ ${describe(s.element as z.ZodTypeAny)} ]`;
    if (s instanceof z.ZodEnum) return (s.options as unknown as string[]).join(" | ");
    if (s instanceof z.ZodString) return "string";
    if (s instanceof z.ZodNumber) return "number";
    if (s instanceof z.ZodBoolean) return "boolean";
    if (s instanceof z.ZodNull) return "null";
    if (s instanceof z.ZodOptional) return `${describe(inner(s))} (optional)`;
    if (s instanceof z.ZodNullable) return `${describe(inner(s))} | null`;
    if (s instanceof z.ZodDefault) return describe(inner(s));
    return "value";
  }
}

export function aiConfiguredFlag(): boolean {
  return hasConfiguredProviders();
}

export function aiModelName(): string {
  // Try multi-provider chain first
  const chain = getProviderChain();
  if (chain.length > 0) {
    return chain[0].model;
  }
  // Legacy single-provider fallback
  return env.aiModel;
}
