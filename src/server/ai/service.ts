import { z } from "zod";
import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { chatCompletion } from "@/server/ai/provider";
import { AI_SCHEMAS, type AiAction, type AiOutput } from "@/server/ai/schemas";
import { env, isAiConfigured } from "@/lib/env";
import type { AiGenerationType } from "@prisma/client";

/**
 * AI service — prompt building, JSON extraction, Zod validation, audit trail.
 *
 * Guarantees:
 *  - AI output is never applied to a quotation without owner confirmation.
 *  - Every response is validated against a strict Zod schema; failures become
 *    VALIDATION_ERROR records and never reach the UI as "success".
 *  - Every call is recorded on the AiGeneration table for audit + cost tracking.
 */

const ACTION_TO_TYPE: Record<AiAction, AiGenerationType> = {
  generateQuote: "GENERATE_QUOTE",
  suggestLineItems: "SUGGEST_LINE_ITEMS",
  improveDescription: "IMPROVE_DESCRIPTION",
  draftScope: "DRAFT_SCOPE",
  draftSchedule: "DRAFT_SCHEDULE",
  draftMethodStatement: "DRAFT_METHOD_STATEMENT",
  draftRiskAssessment: "DRAFT_RISK_ASSESSMENT",
};

export function aiTypeForAction(action: AiAction): AiGenerationType {
  return ACTION_TO_TYPE[action];
}

const TYPE_LABEL: Record<AiAction, string> = {
  generateQuote: "a quotation",
  suggestLineItems: "line items",
  improveDescription: "an improved description",
  draftScope: "a scope of works",
  draftSchedule: "a schedule",
  draftMethodStatement: "a method statement",
  draftRiskAssessment: "a risk assessment",
};

const SYSTEM_PROMPT = `You are a quotation assistant for UK trade businesses (electricians, plumbers, builders, etc).
You draft professional, safe, UK-compliant content for customer quotations.
Rules:
- Only respond with valid JSON. No markdown, no commentary.
- Use UK English and UK units (m, m², £).
- Labour is listed as hours and an hourly rate (GBP pence). Materials as quantity and unit cost.
- Always flag anything that needs professional judgement with a "note" field.
- Risk assessments must follow UK HSE hierarchy of control principles.
- Never invent company details, licence numbers or personal data.`;

/** A quote job brief assembled from the quotation so far. */
export interface QuoteBrief {
  title?: string;
  description?: string;
  siteAddress?: string;
  clientName?: string;
  lineItems?: Array<{ description: string; category: string; quantity: number; unit: string; unitCostPence?: number | null }>;
}

/** Build a job brief from a quotation row. */
export function briefFromQuote(quote: {
  title: string | null;
  description: string | null;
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
    throw new ApiError("AI is not configured. Add OPENAI_API_KEY to your environment.", 503);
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

export function sanitiseBrief(brief: QuoteBrief): QuoteBrief {
  const copy: QuoteBrief = {
    title: brief.title ? sanitiseUserText(brief.title) : undefined,
    description: brief.description ? sanitiseUserText(brief.description) : undefined,
    siteAddress: brief.siteAddress ? sanitiseUserText(brief.siteAddress) : undefined,
    clientName: brief.clientName ? sanitiseUserText(brief.clientName) : undefined,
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
// Prompt construction
// ---------------------------------------------------------------------------

function buildPrompt(action: AiAction, brief: QuoteBrief, input: Record<string, unknown>): string {
  const context = [
    brief.title ? `Job title: ${brief.title}` : null,
    brief.description ? `Job description: ${brief.description}` : null,
    brief.siteAddress ? `Site address: ${brief.siteAddress}` : null,
    brief.clientName ? `Client: ${brief.clientName}` : null,
    brief.lineItems && brief.lineItems.length > 0
      ? `Existing line items:\n${brief.lineItems
          .map((li) => `- [${li.category}] ${li.description} (qty ${li.quantity} ${li.unit || "unit"})${li.unitCostPence != null ? ` @ ${li.unitCostPence}p` : ""}`)
          .join("\n")}`
      : null,
    input.instructions ? `Additional instructions: ${sanitiseUserText(String(input.instructions))}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  return `${context ? `CONTEXT:\n${context}\n\n` : ""}TASK: generate ${TYPE_LABEL[action]}.\nOUTPUT MUST BE A SINGLE JSON OBJECT matching this exact schema:\n${describeSchema(AI_SCHEMAS[action])}`;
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
  return isAiConfigured();
}

export function aiModelName(): string {
  return env.aiModel;
}
