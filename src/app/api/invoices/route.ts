import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { createInvoiceFromQuotation, createManualInvoice, listInvoices, type InvoiceListOptions } from "@/server/invoices";
import { invoiceCreateSchema } from "@/lib/validators";
import { intParam } from "@/lib/query";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";
import type { InvoiceStatus } from "@prisma/client";

const VALID_STATUSES: InvoiceStatus[] = ["DRAFT", "SENT", "PARTIAL", "PAID", "OVERDUE", "VOID", "ISSUED"];

// POST /api/invoices — create a manual invoice, or invoice an ACCEPTED quotation
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:create");
    const limited = rateLimitHeaders(`create-invoice:${getClientIp(req)}`, { limit: 30, windowMs: 60_000 });
    if (limited) return limited;
    const body = await readJson(req);
    const parsed = invoiceCreateSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid invoice", 400, parsed.error.flatten().fieldErrors);
    }
    const opts = {
      clientId: parsed.data.clientId,
      title: parsed.data.title,
      description: parsed.data.description,
      isCisReverseCharge: parsed.data.isCisReverseCharge,
      cisDeductionRate: parsed.data.cisDeductionRate,
      clientIsBusiness: parsed.data.clientIsBusiness,
      paymentDueDays: parsed.data.paymentDueDays,
      lineItems: parsed.data.lineItems?.map((li) => ({
        description: li.description,
        quantity: li.quantity,
        unit: li.unit,
        unitCostPence: li.unitCostPence ?? null,
        labourHours: li.labourHours ?? null,
        labourRatePencePerHour: li.labourRatePencePerHour ?? null,
        vatRateBp: li.vatRateBp,
        isConfirmed: li.isConfirmed,
        isAiSuggested: li.isAiSuggested,
        isManual: li.isManual,
      })),
    };

    const invoice = parsed.data.sourceQuotationId
      ? await createInvoiceFromQuotation(session.user.id, parsed.data.sourceQuotationId, opts)
      : await createManualInvoice(session.user.id, opts);

    await writeAudit({
      action: "invoice.create",
      userId: session.user.id,
      businessId,
      invoiceId: invoice.id,
      metadata: {
        invoiceNumber: invoice.invoiceNumber,
        sourceQuotationId: invoice.sourceQuotationId ?? null,
      },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "invoices", id: invoice.id });
    return jsonOk({ invoice }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}

// GET /api/invoices?q=&status=&type=&page=&limit=&sort=
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session: _session, businessId, activeTeamId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:read");
    const url = new URL(req.url);
    const status = (url.searchParams.get("status") as InvoiceStatus | null) ?? undefined;
    const typeParam = url.searchParams.get("type");
    const opts: InvoiceListOptions = {
      q: url.searchParams.get("q") ?? undefined,
      status: status && VALID_STATUSES.includes(status) ? status : undefined,
      type: typeParam === "CREDIT_NOTE" ? "CREDIT_NOTE" : typeParam === "INVOICE" ? "INVOICE" : undefined,
      createdById: url.searchParams.get("createdById") ?? undefined,
      assignedToId: url.searchParams.get("assignedToId") ?? undefined,
      teamId: activeTeamId,
      page: intParam(url.searchParams.get("page"), 1, { min: 1 }),
      limit: intParam(url.searchParams.get("limit"), 20, { min: 1 }),
      sort: (url.searchParams.get("sort") as InvoiceListOptions["sort"]) ?? "updated",
    };
    const result = await listInvoices(businessId, opts);
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}