import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { getQuoteForOwner } from "@/server/quotations";
import { getInvoiceForOwner } from "@/server/invoices";
import { db } from "@/server/db";
import { log } from "@/lib/log";
import { runAiAction, recordAiGeneration, sanitiseBrief, truncateInputValue, AiValidationError, aiConfiguredFlag, aiModelName, aiTypeForAction, aiPermissionForAction, assertAiDailyQuota, OFFLINE_MODEL, type QuoteBrief } from "@/server/ai/service";
import { runOfflineAction } from "@/server/ai/offline";
import { AI_SCHEMAS, type AiAction } from "@/server/ai/schemas";
import { isAiConfigured } from "@/lib/env";
import { writeAudit } from "@/server/audit";
import { guardCheck, guardNote, guardKeyForIp } from "@/server/security-guard";

export { OFFLINE_MODEL };

/**
 * Single-flight registry: one in-flight generation per (user, action, document).
 * Double-clicks across panels or browser tabs can't queue a second billable
 * provider call while the first is still running — the duplicate gets a 409.
 * Entries are deleted when the request settles; in-memory per process.
 */
const aiInFlight = new Set<string>();

const bodySchema = z.object({
  action: z.enum(Object.keys(AI_SCHEMAS) as [AiAction, ...AiAction[]]),
  quotationId: z.string().min(1).optional(),
  invoiceId: z.string().min(1).optional(),
  instructions: z.string().max(2000).optional(),
  input: z.record(z.string(), z.unknown()).optional(),
});

function modelName(): string {
  return isAiConfigured() ? aiModelName() : OFFLINE_MODEL;
}

// GET /api/ai — report AI availability so the UI can label the mode honestly.
export async function GET() {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "quotation:read");
    return jsonOk({ configured: aiConfiguredFlag(), model: modelName() });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/ai — run one structured AI action for the signed-in business.
// Uses the LLM provider when configured (unless the business has enabled
// aiPrivacyMode, which forces the keyless offline starter so data never leaves
// the machine). Returns validated output only; nothing is written here.
export async function POST(req: NextRequest) {
  // Single-flight key set after the body is parsed; released in `finally` so
  // the lock always clears even when the handler errors.
  let flightKey: string | undefined;
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;

    // AI calls (or offline generation) can be hammered — cap per-user rate.
    // A rejected burst is a cost-abuse signal (§15 AI-02): weigh it into the
    // behavioural guard so a sustained flood escalates to a throttle/ban.
    const ip = getClientIp(req) ?? "unknown";
    const bucketKey = `ai:${session.user.id}:${ip}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 30, windowMs: 60_000 });
    if (rl) {
      guardNote(guardKeyForIp(ip), "ai-spike");
      return rl;
    }

    // Behavioural guard: an address repeatedly hitting the AI route (or any
    // other guarded route) gets throttled/banned before the rate limit alone.
    const guard = guardCheck(guardKeyForIp(ip), { route: "/api/ai" });
    if (!guard.allow) {
      await writeAudit({ action: "ai.guard_blocked", businessId, ip, metadata: { level: guard.level } });
      return NextResponse.json(
        { ok: false, error: guard.message },
        { status: guard.status, headers: guard.headers },
      );
    }

    const body = await readJson(req);
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid request", 400, parsed.error.flatten().fieldErrors);
    }
    const { action, quotationId, invoiceId, instructions, input } = parsed.data;

    // Permission follows the action (§15 AI-04): invoice-flavoured actions
    // (chaser/invoice/receivables) read invoice data, so they require
    // invoice:read rather than the blanket quotation:create.
    authorizeOrg(orgCtx, aiPermissionForAction(action));

    // Single-flight per (user, action, document) — see `aiInFlight` above.
    flightKey = `${session.user.id}:${action}:${quotationId ?? "-"}:${invoiceId ?? "-"}`;
    if (aiInFlight.has(flightKey)) {
      return jsonError(
        "An AI request for this document is already in progress. Wait for it to finish, or check another tab.",
        409,
      );
    }
    aiInFlight.add(flightKey);

    // Load quote context (optional) — tenant-scoped.
    let brief: QuoteBrief | undefined;
    if (quotationId) {
      const quote = await getQuoteForOwner(session.user.id, businessId, quotationId);
      brief = sanitiseBrief({
        title: quote.title,
        description: quote.description,
        tradeType: quote.tradeType ?? undefined,
        specFields: quote.specFields.map((f) => ({ key: f.key, label: f.label, value: f.value ?? null })),
        siteAddress: [quote.siteAddressLine1, quote.siteCity].filter(Boolean).join(", ") || undefined,
        clientName: quote.client?.name || quote.client?.companyName || undefined,
        lineItems: quote.lineItems.map((li) => ({
          description: li.description,
          category: li.category,
          quantity: li.quantity,
          unit: li.unit,
          unitCostPence: li.unitCostPence ?? null,
        })),
      });
    }

    const settings = await db.businessSettings.findUnique({ where: { businessId } });
    const privacyMode = settings?.aiPrivacyMode ?? false;

    // §15 AI-02 — per-tenant daily budget on the provider-backed path only.
    // Offline/privacy generations are deterministic and free, so they never
    // consume the budget. A 429 here is thrown before the inner try, so it is
    // never mis-recorded as a failed AI attempt.
    if (!privacyMode && isAiConfigured()) {
      await assertAiDailyQuota(businessId, { userId: session.user.id, ip });
    }

    // Invoice context (optional) — tenant-scoped.
    let invoiceContext: Record<string, unknown> = {};
    if (invoiceId) {
      const invoice = await getInvoiceForOwner(session.user.id, businessId, invoiceId);
      const business = await db.business.findFirst({
        where: { id: businessId },
        select: { name: true, phone: true, email: true },
      });
      invoiceContext = {
        invoiceNumber: invoice.invoiceNumber,
        outstandingPence: invoice.outstandingPence,
        clientName: invoice.client?.companyName || invoice.client?.name,
        clientIsBusiness: invoice.clientIsBusiness,
        daysLate: invoice.dueAt ? Math.max(0, Math.floor((Date.now() - new Date(`${invoice.dueAt}T00:00:00`).getTime()) / 86_400_000)) : 0,
        dueDate: invoice.dueAt,
        businessName: business?.name ?? null,
        businessPhone: business?.phone ?? null,
        businessEmail: business?.email ?? null,
      };
    }

    // Client `input` is unbounded by nature — bound it before it reaches the
    // model or the audit record (also caps AiGeneration.prompt row size).
    const promptInput = { ...(truncateInputValue(input) as Record<string, unknown> | undefined), ...invoiceContext, instructions };
    const model = privacyMode ? OFFLINE_MODEL : modelName();

    // Persist a bounded prompt only (diagnostic, not a data store).
    const promptJson = (() => {
      const json = JSON.stringify({ brief, input: promptInput });
      return json.length > 200_000 ? json.slice(0, 200_000) : json;
    })();

    try {
      const { output, raw } = privacyMode || !isAiConfigured()
        ? runOfflineAction(action, brief ?? {}, promptInput)
        : await runAiAction(action, brief ?? {}, promptInput);

      await recordAiGeneration({
        businessId,
        quotationId,
        invoiceId,
        userId: session.user.id,
        type: aiTypeForAction(action),
        model,
        prompt: promptJson,
        rawResponse: raw,
        validated: JSON.stringify(output),
        status: "SUCCESS",
      });

      await writeAudit({
        action: `ai.${action}`,
        businessId,
        userId: session.user.id,
        quotationId: quotationId ?? null,
        invoiceId: invoiceId ?? null,
        metadata: { model, privacyMode },
        ip: getClientIp(req),
      });

      return jsonOk({ output, action, model, configured: aiConfiguredFlag() });
    } catch (e) {
      // Online provider failed — fall back to deterministic offline generator
      // so the user always gets a result instead of an error.
      if (!privacyMode && isAiConfigured()) {
        log("warn", "ai.provider_fallback_to_offline", { error: e instanceof Error ? e.message : String(e) });

        const { output, raw } = runOfflineAction(action, brief ?? {}, promptInput);

        await recordAiGeneration({
          businessId,
          quotationId,
          invoiceId,
          userId: session.user.id,
          type: aiTypeForAction(action),
          model: OFFLINE_MODEL,
          prompt: promptJson,
          rawResponse: raw,
          validated: JSON.stringify(output),
          status: "MODEL_ERROR",
          errorCode: "fallback_offline",
        });

        await writeAudit({
          action: `ai.${action}`,
          businessId,
          userId: session.user.id,
          quotationId: quotationId ?? null,
          invoiceId: invoiceId ?? null,
          metadata: { model: OFFLINE_MODEL, privacyMode, fallbackOffline: true },
          ip: getClientIp(req),
        });

        return jsonOk({ output, action, model: OFFLINE_MODEL, configured: false });
      }

      const status = e instanceof AiValidationError ? "VALIDATION_ERROR" : "MODEL_ERROR";
      const errorCode = e instanceof AiValidationError ? "validation_failed" : "model_error";
      await recordAiGeneration({
        businessId,
        quotationId,
        invoiceId,
        userId: session.user.id,
        type: aiTypeForAction(action),
        model,
        prompt: promptJson,
        status,
        errorCode,
      });
      throw e;
    }
  } catch (e) {
    return handleApiError(e);
  } finally {
    if (flightKey) aiInFlight.delete(flightKey);
  }
}
