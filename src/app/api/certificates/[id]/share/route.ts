import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getCertificate } from "@/server/certificates";
import { handleApiError, jsonOk, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { db } from "@/server/db";
import crypto from "crypto";
import { rateLimitHeaders } from "@/server/rate-limit";

const SHARE_TOKEN_LENGTH = 24;
const SHARE_TTL_DAYS = 30;

// POST /api/certificates/:id/share — create a share link
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "certificate:read");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    // Verify certificate exists
    await getCertificate(businessId, id);

    // Check if share link already exists for this certificate
    const existingLink = await db.shareLink.findFirst({
      where: { certificateId: id, businessId },
    });

    if (existingLink) {
      // Return existing link
      const baseUrl = process.env.APP_URL || "http://localhost:3000";
      const url = `${baseUrl}/s/${existingLink.token}`;

      await writeAudit({
        action: "certificate.share_view",
        userId: session.user.id,
        businessId,
        metadata: { certificateId: id, shareToken: existingLink.token },
        ip: getClientIp(req),
      });

      return jsonOk({ url, token: existingLink.token, expiresAt: existingLink.expiresAt });
    }

    // Create new share link
    const token = crypto.randomBytes(SHARE_TOKEN_LENGTH).toString("base64url");
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + SHARE_TTL_DAYS);

    await db.shareLink.create({
      data: {
        businessId,
        certificateId: id,
        token,
        documentType: "CERTIFICATE",
        expiresAt,
      },
    });

    const baseUrl = process.env.APP_URL || "http://localhost:3000";
    const url = `${baseUrl}/s/${token}`;

    await writeAudit({
      action: "certificate.share_create",
      userId: session.user.id,
      businessId,
      metadata: { certificateId: id, shareToken: token },
      ip: getClientIp(req),
    });

    return jsonOk({ url, token, expiresAt }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
