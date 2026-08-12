import { NextRequest } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/server/session";
import { getQuoteForOwner, updateQuote, snapshotRevision } from "@/server/quotations";
import { quotationPatchSchema, lineItemsSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { parseISODate } from "@/lib/format";

// GET /api/quotations/[id]
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const quote = await getQuoteForOwner(session.user.id, id);
    return jsonOk({ quote });
  } catch (e) {
    return handleApiError(e);
  }
}

// PATCH /api/quotations/[id] — autosave: fields and/or lineItems, recomputes totals
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const body = await readJson(req);

    let fields: Record<string, unknown> | undefined;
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
    const quote = await updateQuote(session.user.id, id, patch, lineItems?.data);

    await writeAudit({
      action: "quotation.update",
      userId: session.user.id,
      metadata: { quotationId: quote.id, hasLineItems: Boolean(lineItems) },
    });

    return jsonOk({ quote });
  } catch (e) {
    return handleApiError(e);
  }
}

// DELETE /api/quotations/[id] — soft-archive (status ARCHIVED). Real history is kept.
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const { setQuoteStatus } = await import("@/server/quotations");
    const quote = await setQuoteStatus(session.user.id, id, "ARCHIVED");
    await writeAudit({ action: "quotation.archive", userId: session.user.id, metadata: { quotationId: quote.id, quoteNumber: quote.quoteNumber } });
    return jsonOk({ quote });
  } catch (e) {
    return handleApiError(e);
  }
}

// ---------------------------------------------------------------------------

type FieldData = z.infer<typeof quotationPatchSchema>;

function toPatch(fields: FieldData | undefined, userId: string) {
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
  return patch;
}