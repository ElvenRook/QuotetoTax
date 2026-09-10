import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { createCreditNote, listInvoices, type InvoiceListOptions } from "@/server/invoices";
import { intParam } from "@/lib/query";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { z } from "zod";

const creditNoteCreateSchema = z.object({
  originalInvoiceId: z.string().min(1),
  reason: z.string().optional(),
  title: z.string().optional(),
  lineItems: z
    .array(
      z.object({
        description: z.string().min(1),
        quantity: z.number().min(0),
        unit: z.string().optional(),
        unitCostPence: z.number().nullable().optional(),
        labourHours: z.number().nullable().optional(),
        labourRatePencePerHour: z.number().nullable().optional(),
        vatRateBp: z.number().int().min(0).max(100000),
        isConfirmed: z.boolean().optional(),
        isAiSuggested: z.boolean().optional(),
        isManual: z.boolean().optional(),
      }),
    )
    .optional(),
});

// POST /api/credit-notes — create a credit note against a PAID invoice
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:create");
    const limited = rateLimitHeaders(`create-credit-note:${getClientIp(req)}`, { limit: 30, windowMs: 60_000 });
    if (limited) return limited;
    const body = await readJson(req);
    const parsed = creditNoteCreateSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid credit note", 400, parsed.error.flatten().fieldErrors);
    }

    const creditNote = await createCreditNote(session.user.id, {
      originalInvoiceId: parsed.data.originalInvoiceId,
      reason: parsed.data.reason,
      title: parsed.data.title,
      lineItems: parsed.data.lineItems?.map((li) => ({
        description: li.description,
        quantity: li.quantity,
        unit: li.unit ?? "",
        unitCostPence: li.unitCostPence ?? null,
        labourHours: li.labourHours ?? null,
        labourRatePencePerHour: li.labourRatePencePerHour ?? null,
        vatRateBp: li.vatRateBp,
        isConfirmed: li.isConfirmed ?? true,
        isAiSuggested: li.isAiSuggested ?? false,
        isManual: li.isManual ?? true,
      })),
    });

    await writeAudit({
      action: "credit-note.create",
      userId: session.user.id,
      businessId,
      invoiceId: creditNote.id,
      metadata: {
        creditNoteNumber: creditNote.invoiceNumber,
        originalInvoiceId: parsed.data.originalInvoiceId,
      },
      ip: getClientIp(req),
    });
    return jsonOk({ creditNote }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}

// GET /api/credit-notes?q=&status=&page=&limit=&sort=
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session } = orgCtx;
    authorizeOrg(orgCtx, "invoice:read");
    const url = new URL(req.url);
    const status = url.searchParams.get("status");
    const VALID_STATUSES = ["DRAFT", "ISSUED", "VOID"];
    const opts: InvoiceListOptions = {
      q: url.searchParams.get("q") ?? undefined,
      type: "CREDIT_NOTE",
      status: status && VALID_STATUSES.includes(status) ? (status as InvoiceListOptions["status"]) : undefined,
      page: intParam(url.searchParams.get("page"), 1, { min: 1 }),
      limit: intParam(url.searchParams.get("limit"), 20, { min: 1 }),
      sort: (url.searchParams.get("sort") as InvoiceListOptions["sort"]) ?? "updated",
    };
    const result = await listInvoices(session.user.id, opts);
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
