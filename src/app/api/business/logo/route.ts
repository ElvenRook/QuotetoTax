import { NextRequest, NextResponse } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getBusinessLogo, setBusinessLogo, clearBusinessLogo } from "@/server/businesses";
import { getClientIp, handleApiError, jsonError, jsonOk } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { rateLimitHeaders } from "@/server/rate-limit";

const ALLOWED = ["image/png", "image/jpeg", "image/webp"];

// POST /api/business/logo — upload logo (≤ 2 MB, content sniffed)
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "business:update");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    // Reject oversized bodies before buffering the multipart form — the
    // server would otherwise parse the whole request before we ever look at
    // the file (a 100 MB upload is cheap for an attacker, not for us).
    const contentLength = Number(req.headers.get("content-length") ?? "0");
    if (contentLength > 2 * 1024 * 1024 + 64 * 1024) {
      return jsonError("Logo must be smaller than 2 MB", 413);
    }

    const form = await req.formData();
    const file = form.get("logo");
    if (!(file instanceof File)) return jsonError("No logo file provided", 400);

    if (file.size > 2 * 1024 * 1024) {
      return jsonError("Logo must be smaller than 2 MB", 400);
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const type = sniffType(buffer);
    if (!type || !ALLOWED.includes(type)) {
      return jsonError("Logo must be a valid PNG, JPEG or WebP image", 400);
    }

    const business = await setBusinessLogo(session.user.id, buffer, type, file.size, businessId);
    await writeAudit({
      action: "business.logo_update",
      businessId: business.id,
      userId: session.user.id,
      ip: getClientIp(req),
    });
    return jsonOk({ updated: true });
  } catch (e) {
    return handleApiError(e);
  }
}

// GET /api/business/logo — serve the logo (authenticated, nosniff)
export async function GET(_req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "business:read");
    const logo = await getBusinessLogo(session.user.id, businessId);
    if (!logo) return jsonError("No logo uploaded", 404);
    const blob = new Blob([logo.data as unknown as ArrayBuffer], { type: logo.mimeType });
    return new NextResponse(blob, {
      headers: {
        "Content-Type": logo.mimeType,
        "Cache-Control": "private, max-age=3600",
        "Content-Length": String(logo.sizeBytes),
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline",
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}

// DELETE /api/business/logo — remove the logo
export async function DELETE(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "business:update");
    const _rl = rateLimitHeaders(`mut:delete:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const business = await clearBusinessLogo(session.user.id, businessId);
    await writeAudit({
      action: "business.logo_remove",
      businessId: business.id,
      userId: session.user.id,
      ip: getClientIp(req),
    });
    return jsonOk({ updated: true });
  } catch (e) {
    return handleApiError(e);
  }
}

function sniffType(buffer: Buffer): string | null {
  const sig = buffer.subarray(0, 8).toString("hex");
  if (sig.startsWith("89504e470d0a1a0a")) return "image/png";
  if (sig.startsWith("ffd8ff")) return "image/jpeg";
  if (sig.startsWith("52494646")) return "image/webp";
  return null;
}