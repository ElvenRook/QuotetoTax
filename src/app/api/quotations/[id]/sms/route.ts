import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk, readJson } from "@/server/api-utils";
import { sendQuoteSms } from "@/server/sms-senders";
import { createShareLink } from "@/server/shares";
import { sendQuoteSmsSchema } from "@/lib/validators";
import { rateLimitHeaders } from "@/server/rate-limit";

// POST /api/quotations/[id]/sms
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "quotations:send");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    const { id } = await params;

    const body = await readJson(req);
    const parsed = sendQuoteSmsSchema.safeParse(body);
    if (!parsed.success) {
      return handleApiError(parsed.error);
    }

    // IV-03: the server always mints the share link — a client-supplied
    // shareUrl is stripped by the schema and can never enter the message.
    const share = await createShareLink(orgCtx.businessId, {
      quotationId: id,
    });

    await sendQuoteSms(
      orgCtx.businessId,
      id,
      parsed.data.to,
      parsed.data.quoteNumber ?? id,
      parsed.data.totalPence ?? 0,
      share.url,
    );

    return jsonOk({ sent: true });
  } catch (e) {
    return handleApiError(e);
  }
}
