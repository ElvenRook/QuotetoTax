import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { attachFileToCertificate } from "@/server/certificates";
import { handleApiError, jsonOk, jsonError, getClientIp, requireContentLength } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { sniffMimeType } from "@/lib/sniff";
import { rateLimitHeaders } from "@/server/rate-limit";

const MAX_UPLOAD_SIZE = 10 * 1024 * 1024; // 10 MB
const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
]);

// POST /api/certificates/:id/upload — attach a file to an existing certificate
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "certificate:update");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    // IV-04: check Content-Length BEFORE formData() buffers into memory
    // (was checked after — far too late), then re-check the actual buffer below.
    const reject = requireContentLength(req, MAX_UPLOAD_SIZE + 64 * 1024);
    if (reject) return reject;

    const form = await req.formData();
    const file = form.get("file");
    if (!file || typeof file === "string") {
      return jsonError("No file provided", 400);
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    // Double-check size after reading (content-length may be absent or spoofed)
    if (buffer.length > MAX_UPLOAD_SIZE) {
      return jsonError(`File too large. Maximum size is ${MAX_UPLOAD_SIZE / 1024 / 1024} MB`, 400);
    }

    // Validate MIME type via magic bytes, not client-supplied file.type
    const sniffedMime = sniffMimeType(buffer);
    if (!sniffedMime || !ALLOWED_MIME_TYPES.has(sniffedMime)) {
      return jsonError("Only PDF, PNG, and JPEG files are allowed", 400);
    }

    const cert = await attachFileToCertificate(businessId, id, {
      buffer,
      originalFileName: file.name,
      mimeType: sniffedMime,
    });

    await writeAudit({
      action: "certificate.file_attached",
      userId: session.user.id,
      businessId,
      metadata: { certificateId: cert.id, fileName: file.name, sizeBytes: buffer.length },
      ip: getClientIp(req),
    });

    return jsonOk({ certificate: cert });
  } catch (e) {
    return handleApiError(e);
  }
}
