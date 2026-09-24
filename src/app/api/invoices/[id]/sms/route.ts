import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk, readJson } from "@/server/api-utils";
import { sendInvoiceSms } from "@/server/sms-senders";
import { createShareLink } from "@/server/shares";
import { z } from "zod";
import { rateLimitHeaders } from "@/server/rate-limit";

const sendInvoiceSmsSchema = z.object({
  to: z.string().min(8).max(20),
  shareUrl: z.string().url().optional(),
  invoiceNumber: z.string().optional(),
  totalPence: z.number().int().optional(),
});

// POST /api/invoices/[id]/sms
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "invoices:send");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    const { id } = await params;

    const body = await readJson(req);
    const parsed = sendInvoiceSmsSchema.safeParse(body);
    if (!parsed.success) {
      return handleApiError(parsed.error);
    }

    let shareUrl = parsed.data.shareUrl;
    if (!shareUrl) {
      const share = await createShareLink(orgCtx.businessId, {
        invoiceId: id,
      });
      shareUrl = share.url;
    }

    await sendInvoiceSms(
      orgCtx.businessId,
      id,
      parsed.data.to,
      parsed.data.invoiceNumber ?? id,
      parsed.data.totalPence ?? 0,
      shareUrl,
    );

    return jsonOk({ sent: true });
  } catch (e) {
    return handleApiError(e);
  }
}
