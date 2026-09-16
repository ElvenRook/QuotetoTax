import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { createQuoteDraft, listQuotations, type QuoteListOptions } from "@/server/quotations";
import { quotationCandidateSchema } from "@/lib/validators";
import { intParam } from "@/lib/query";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";
import type { QuoteStatus } from "@prisma/client";

const VALID_STATUSES: QuoteStatus[] = ["DRAFT", "SENT", "ACCEPTED", "REJECTED", "EXPIRED", "ARCHIVED"];

// POST /api/quotations — create a draft
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session } = orgCtx;
    authorizeOrg(orgCtx, "quotation:create");
    const limited = rateLimitHeaders(`create-quotation:${getClientIp(req)}`, { limit: 30, windowMs: 60_000 });
    if (limited) return limited;
    const body = await readJson(req);
    const parsed = quotationCandidateSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid quotation", 400, parsed.error.flatten().fieldErrors);
    }
    const quote = await createQuoteDraft(session.user.id, parsed.data);
    await writeAudit({
      action: "quotation.create",
      userId: session.user.id,
      businessId: quote.businessId,
      metadata: { quotationId: quote.id, quoteNumber: quote.quoteNumber },
      ip: getClientIp(req),
    });
    broadcast(quote.businessId, { type: "data-changed", domain: "quotations", id: quote.id });
    return jsonOk({ quote }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}

// GET /api/quotations?q=&status=&page=&limit=&sort=
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session: _session, businessId, activeTeamId } = orgCtx;
    authorizeOrg(orgCtx, "quotation:read");
    const url = new URL(req.url);
    const status = (url.searchParams.get("status") as QuoteStatus | null) ?? undefined;
    const opts: QuoteListOptions = {
      q: url.searchParams.get("q") ?? undefined,
      status: status && VALID_STATUSES.includes(status) ? status : undefined,
      createdById: url.searchParams.get("createdById") ?? undefined,
      assignedToId: url.searchParams.get("assignedToId") ?? undefined,
      teamId: activeTeamId,
      page: intParam(url.searchParams.get("page"), 1, { min: 1 }),
      limit: intParam(url.searchParams.get("limit"), 20, { min: 1 }),
      sort: (url.searchParams.get("sort") as QuoteListOptions["sort"]) ?? "updated",
    };
    const result = await listQuotations(businessId, opts);
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}