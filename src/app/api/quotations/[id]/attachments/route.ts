import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { getClientIp, handleApiError, jsonOk, jsonError } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { saveAttachmentFile, deleteAttachmentFile } from "@/server/storage";
import { getBusinessByOwnerIdOrDefault } from "@/server/businesses";
import crypto from "node:crypto";

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_FILE_SIZE = 2 * 1024 * 1024; // 2 MB
const MAX_FILES = 10;

function sniffType(buffer: Buffer): string | null {
  const sig = buffer.subarray(0, 8).toString("hex");
  if (sig.startsWith("89504e470d0a1a0a")) return "image/png";
  if (sig.startsWith("ffd8ff")) return "image/jpeg";
  if (sig.startsWith("52494646")) return "image/webp";
  return null;
}

/** POST /api/quotations/[id]/attachments — upload photo(s) */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const businessId = await resolveBusinessId(session.user.id);

    // Rate limit
    const bucketKey = `quotation-attachments:${session.user.id}`;
    const limited = rateLimit(bucketKey, { limit: 60, windowMs: 60_000 });
    if (limited) return limited;

    // Check quote exists and is owned by this business
    const quote = await db.quotation.findFirst({ where: { id, businessId } });
    if (!quote) throw new ApiError("Quotation not found", 404);

    // Count existing attachments
    const existingCount = await db.attachment.count({
      where: { quotationId: id, kind: "QUOTATION_PHOTO" },
    });

    const form = await req.formData();
    const files = form.getAll("files").filter((f): f is File => f instanceof File);

    if (files.length === 0) return jsonError("No files provided", 400);
    if (existingCount + files.length > MAX_FILES) {
      return jsonError(`Too many files. Maximum is ${MAX_FILES} per quotation.`, 400);
    }

    const created: Array<{ id: string; filename: string; contentType: string; sizeBytes: number; createdAt: Date }> = [];

    for (const file of files) {
      if (file.size > MAX_FILE_SIZE) {
        return jsonError(`File "${file.name}" exceeds the 2 MB limit.`, 400);
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      const contentType = sniffType(buffer);
      if (!contentType || !ALLOWED_TYPES.includes(contentType)) {
        return jsonError(`File "${file.name}" is not a supported image type. Use JPEG, PNG or WebP.`, 400);
      }

      const storagePath = await saveAttachmentFile(businessId, id, file.name, buffer);

      const attachment = await db.attachment.create({
        data: {
          businessId,
          quotationId: id,
          kind: "QUOTATION_PHOTO",
          filename: file.name,
          contentType,
          sizeBytes: file.size,
          storagePath,
          sha256: crypto.createHash("sha256").update(buffer).digest("hex"),
          sortOrder: existingCount + created.length,
        },
      });

      created.push({
        id: attachment.id,
        filename: attachment.filename,
        contentType: attachment.contentType,
        sizeBytes: attachment.sizeBytes,
        createdAt: attachment.createdAt,
      });
    }

    await writeAudit({
      action: "quotation.attachment_upload",
      userId: session.user.id,
      businessId,
      metadata: { quotationId: id, count: created.length },
      ip: getClientIp(req),
    });

    return jsonOk({ attachments: created }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}

/** GET /api/quotations/[id]/attachments — list attachments for a quotation */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const businessId = await resolveBusinessId(session.user.id);

    const quote = await db.quotation.findFirst({ where: { id, businessId } });
    if (!quote) throw new ApiError("Quotation not found", 404);

    const attachments = await db.attachment.findMany({
      where: { quotationId: id, kind: "QUOTATION_PHOTO" },
      orderBy: { sortOrder: "asc" },
      select: { id: true, filename: true, contentType: true, sizeBytes: true, createdAt: true },
    });

    return jsonOk({ attachments });
  } catch (e) {
    return handleApiError(e);
  }
}

/** DELETE /api/quotations/[id]/attachments — remove an attachment */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const businessId = await resolveBusinessId(session.user.id);

    const body = await req.json().catch(() => ({}));
    const attachmentId = body.attachmentId as string | undefined;
    if (!attachmentId) return jsonError("attachmentId is required", 400);

    const attachment = await db.attachment.findFirst({
      where: { id: attachmentId, quotationId: id, businessId, kind: "QUOTATION_PHOTO" },
    });
    if (!attachment) throw new ApiError("Attachment not found", 404);

    // Delete file from disk (best-effort — don't fail if missing)
    if (attachment.storagePath) {
      await deleteAttachmentFile(attachment.storagePath);
    }

    await db.attachment.delete({ where: { id: attachmentId } });

    await writeAudit({
      action: "quotation.attachment_delete",
      userId: session.user.id,
      businessId,
      metadata: { quotationId: id, attachmentId, filename: attachment.filename },
      ip: getClientIp(req),
    });

    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function resolveBusinessId(userId: string): Promise<string> {
  const business = await getBusinessByOwnerIdOrDefault(userId);
  if (!business) throw new ApiError("No business found", 404);
  return business.id;
}

function rateLimit(key: string, opts: { limit: number; windowMs: number }): ReturnType<typeof jsonError> | null {
  const now = Date.now();
  const store = (globalThis as Record<string, unknown>).__rateLimitStore ??= new Map<string, number[]>();
  const storeMap = store as Map<string, number[]>;
  const timestamps = storeMap.get(key) ?? [];
  const recent = timestamps.filter((t) => now - t < opts.windowMs);
  if (recent.length >= opts.limit) return jsonError("Too many requests", 429);
  recent.push(now);
  storeMap.set(key, recent);
  return null;
}
