import { NextRequest, NextResponse } from "next/server";
import { ApiError } from "@/server/errors";
import { requireApiUser } from "@/server/session";
import { clearAppBrandingLogo, getAppBrandingLogo, isAppBrandingAdmin, setAppBrandingLogo } from "@/server/app-branding";
import { getClientIp, handleApiError, jsonError, jsonOk, requireContentLength } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { rateLimitHeaders } from "@/server/rate-limit";
import { sniffMimeType } from "@/lib/sniff";

const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

const FALLBACK_LOGO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="9" fill="#1769aa"/><path d="M11 7h18a3 3 0 0 1 3 3v20a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3V10a3 3 0 0 1 3-3Z" fill="none" stroke="#fff" stroke-width="2"/><path d="m15 22 4 4 7-9" fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"/></svg>`;

// Branding lives in the DB and changes at runtime — never prerender this
// route (build-time exec would bake one response into the build output and
// breaks Docker builds, which have no database).
export const dynamic = "force-dynamic";

async function requireBrandingAdmin() {
  const session = await requireApiUser();
  if (!isAppBrandingAdmin(session.user.id)) {
    throw new ApiError("Forbidden", 403);
  }
  return session;
}

export async function GET() {
  try {
    const logo = await getAppBrandingLogo();
    if (!logo) {
      return new NextResponse(FALLBACK_LOGO, {
        headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=0, must-revalidate" },
      });
    }

    return new NextResponse(new Blob([logo.data as unknown as BlobPart], { type: logo.mimeType }), {
      headers: {
        "Content-Type": logo.mimeType,
        "Cache-Control": "public, max-age=0, must-revalidate",
        "Content-Length": String(logo.sizeBytes),
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return handleApiError(error, { url: "/api/app-branding/logo", method: "GET" });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireBrandingAdmin();
    const limited = rateLimitHeaders(`app-branding:upload:${session.user.id}`, { limit: 10, windowMs: 60_000 });
    if (limited) return limited;

    const rejected = requireContentLength(req, MAX_LOGO_BYTES + 64 * 1024);
    if (rejected) return rejected;

    const form = await req.formData();
    const file = form.get("logo");
    if (!(file instanceof File)) return jsonError("No logo file provided", 400);
    if (file.size === 0 || file.size > MAX_LOGO_BYTES) {
      return jsonError("Logo must be larger than 0 bytes and no larger than 2 MB", 400);
    }

    const data = Buffer.from(await file.arrayBuffer());
    const mimeType = sniffMimeType(data);
    if (!mimeType || !ALLOWED_MIME_TYPES.has(mimeType)) {
      return jsonError("Logo must be a valid PNG, JPEG or WebP image", 400);
    }

    await setAppBrandingLogo(session.user.id, data, mimeType, data.byteLength);
    await writeAudit({
      action: "app_branding.logo_update",
      userId: session.user.id,
      ip: getClientIp(req),
      metadata: { mimeType, sizeBytes: data.byteLength },
    });
    return jsonOk({ updated: true });
  } catch (error) {
    return handleApiError(error, { url: "/api/app-branding/logo", method: "POST" });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await requireBrandingAdmin();
    const limited = rateLimitHeaders(`app-branding:delete:${session.user.id}`, { limit: 10, windowMs: 60_000 });
    if (limited) return limited;

    await clearAppBrandingLogo(session.user.id);
    await writeAudit({
      action: "app_branding.logo_remove",
      userId: session.user.id,
      ip: getClientIp(req),
    });
    return jsonOk({ updated: true });
  } catch (error) {
    return handleApiError(error, { url: "/api/app-branding/logo", method: "DELETE" });
  }
}