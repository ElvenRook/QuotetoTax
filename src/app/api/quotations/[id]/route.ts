import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getQuoteForOwner, updateQuote, type QuoteLineItemInput, type QuotePatch } from "@/server/quotations";
import { quotationPatchSchema, lineItemsSchema } from "@/lib/validators";
import { handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";
import { parseISODate } from "@/lib/format";
import { rateLimitHeaders } from "@/server/rate-limit";

// GET /api/quotations/[id]
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "quotation:read");
    const { id } = await params;
    const quote = await getQuoteForOwner(session.user.id, businessId, id);
    return jsonOk({ quote });
  } catch (e) {
    return handleApiError(e);
  }
}

// PATCH /api/quotations/[id] — autosave: fields and/or lineItems, recomputes totals
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "quotation:update");
    const { id } = await params;

    const bucketKey = `quotation:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 120, windowMs: 60_000 }); if (rl) return rl;

    const body = await readJson(req);

    let fields: FieldData | undefined;
    if (body.fields !== undefined) {
      const parsedFields = quotationPatchSchema.safeParse(body.fields);
      if (!parsedFields.success) {
        return jsonError("Please check the quotation details", 400, parsedFields.error.flatten().fieldErrors);
      }
      fields = parsedFields.data;
    }

    if (body.lineItems !== undefined && !Array.isArray(body.lineItems)) {
      return jsonError("lineItems must be an array", 400);
    }
    const lineItems = body.lineItems !== undefined ? lineItemsSchema.safeParse(body.lineItems) : undefined;
    if (lineItems && !lineItems.success) {
      return jsonError("Please check the line items", 400, lineItems.error.flatten().fieldErrors);
    }

    const patch = toPatch(fields, session.user.id);
    const result = await updateQuote(businessId, id, patch, lineItems?.data?.map(normalizeLineItem), session.user.id);

    await writeAudit({
      action: "quotation.update",
      userId: session.user.id,
      businessId: result.businessId,
      metadata: { quotationId: result.id, hasLineItems: Boolean(lineItems) },
    });
    broadcast(businessId, { type: "data-changed", domain: "quotations", id: result.id });
    return jsonOk({ quote: result });
  } catch (e) {
    return handleApiError(e);
  }
}

// DELETE /api/quotations/[id] — soft-archive (status ARCHIVED). Real history is kept.
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "quotation:delete");
    const { id } = await params;
    const _rl = rateLimitHeaders(`mut:delete:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { setQuoteStatus } = await import("@/server/quotations");
    const quote = await setQuoteStatus(businessId, id, "ARCHIVED", session.user.id);
    await writeAudit({ action: "quotation.archive", userId: session.user.id, businessId: quote.businessId, metadata: { quotationId: quote.id, quoteNumber: quote.quoteNumber } });
    broadcast(businessId, { type: "data-changed", domain: "quotations", id: quote.id });
    return jsonOk({ quote });
  } catch (e) {
    return handleApiError(e);
  }
}

// ---------------------------------------------------------------------------

type FieldData = z.infer<typeof quotationPatchSchema>;

type LineItemData = z.infer<typeof lineItemsSchema>[number];

function normalizeLineItem(li: LineItemData): QuoteLineItemInput {
  return {
    category: li.category,
    description: li.description,
    quantity: li.quantity,
    unit: li.unit ?? "",
    unitCostPence: li.unitCostPence ?? null,
    labourHours: li.labourHours ?? null,
    labourRatePencePerHour: li.labourRatePencePerHour ?? null,
    markupBp: li.markupBp ?? null,
    isManual: li.isManual ?? true,
    isAiSuggested: li.isAiSuggested ?? false,
    isConfirmed: li.isConfirmed ?? true,
    attributes: li.attributes ?? [],
  };
}

function toPatch(fields: FieldData | undefined, userId: string): QuotePatch {
  if (!fields) return {};
  const patch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (k === "startDate" || k === "completionDate" || k === "validUntil") {
      patch[k] = v ? parseISODate(v as string) : null;
    } else {
      patch[k] = v;
    }
  }
  void userId;
  return patch as QuotePatch;
}