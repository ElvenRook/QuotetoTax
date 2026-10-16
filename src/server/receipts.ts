import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { saveAttachmentFile, deleteAttachmentFile } from "@/server/storage";
import { sanitizeFilename } from "@/lib/files";
import { deriveExpenseVat } from "@/lib/calc/vat-rules";
import { log } from "@/lib/log";

// ---------------------------------------------------------------------------
// Receipt Capture & OCR
//
// Upload receipts, run OCR (stub for now), and match to expenses.
// Money convention: all amounts in integer pence.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ReceiptDto {
  id: string;
  businessId: string;
  expenseId: string | null;
  imagePath: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  ocrStatus: string;
  ocrResult: OcrResult | null;
  ocrError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OcrResult {
  vendorName?: string;
  date?: string;
  totalPence?: number;
  vatPence?: number;
  items?: Array<{ description: string; amountPence: number }>;
  rawText?: string;
}

// ---------------------------------------------------------------------------
// Constants (exported for client-side validation reuse)
// ---------------------------------------------------------------------------

export const MAX_RECEIPT_BYTES = 10 * 1024 * 1024; // 10 MB
export const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

// ---------------------------------------------------------------------------
// Serialization
// ---------------------------------------------------------------------------

function serializeReceipt(row: {
  id: string;
  businessId: string;
  expenseId: string | null;
  imagePath: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  ocrStatus: string;
  ocrResultJson: string | null;
  ocrError: string | null;
  createdAt: Date;
  updatedAt: Date;
}): ReceiptDto {
  let ocrResult: OcrResult | null = null;
  if (row.ocrResultJson) {
    try {
      ocrResult = JSON.parse(row.ocrResultJson) as OcrResult;
    } catch {
      ocrResult = null;
    }
  }
  return {
    id: row.id,
    businessId: row.businessId,
    expenseId: row.expenseId,
    imagePath: row.imagePath,
    originalFilename: row.originalFilename,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    ocrStatus: row.ocrStatus,
    ocrResult,
    ocrError: row.ocrError,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Helpers — content-sniffing (magic bytes, not trusting client MIME)
// ---------------------------------------------------------------------------

import { sniffMimeType } from "@/lib/sniff";
export { sniffMimeType };

// ---------------------------------------------------------------------------
// OCR — AI vision extraction (with offline fallback)
// ---------------------------------------------------------------------------

/**
 * Process receipt OCR. Uses AI vision API when configured, falls back to
 * a manual-review stub when AI is not available.
 */
async function processOcrInternal(
  _receiptId: string,
  imagePath: string,
): Promise<OcrResult> {
  const { runReceiptOcr } = await import("@/server/ai/receipt-ocr");
  return runReceiptOcr(imagePath);
}

// ---------------------------------------------------------------------------
// DAO — tenant-scoped by businessId (resolved from ownerId)
// ---------------------------------------------------------------------------

/**
 * Upload a receipt image. Stores the file and creates a Receipt record.
 */
export async function uploadReceipt(
  ownerId: string,
  businessId: string,
  filename: string,
  contentType: string,
  buffer: Buffer,
  expenseId?: string,
): Promise<ReceiptDto> {
  if (buffer.length > MAX_RECEIPT_BYTES) {
    throw new ApiError("Receipt too large (max 10 MB)", 413);
  }

  // Content-sniff to validate type (don't trust client MIME)
  const sniffedType = sniffMimeType(buffer);
  if (!sniffedType || !ALLOWED_MIME_TYPES.has(sniffedType)) {
    throw new ApiError("Only JPG, PNG, WebP and PDF receipts are accepted", 400);
  }

  const _business = await db.business.findFirst({ where: { id: businessId, deletedAt: null } });

  // If linking to an expense, verify it belongs to this business
  if (expenseId) {
    const expense = await db.businessExpense.findFirst({
      where: { id: expenseId, businessId },
    });
    if (!expense) throw new ApiError("Expense not found", 404);
  }

  const relPath = await saveAttachmentFile(businessId, "receipts", filename, buffer, sniffedType);

  const biz = await db.business.findUnique({ where: { id: businessId }, select: { organizationId: true } });

  const receipt = await db.receipt.create({
    data: {
      businessId,
      organizationId: biz?.organizationId ?? "",
      expenseId: expenseId ?? null,
      imagePath: relPath,
      originalFilename: sanitizeFilename(filename),
      mimeType: sniffedType,
      sizeBytes: buffer.length,
      ocrStatus: "PENDING",
    },
  });

  return serializeReceipt(receipt);
}

/**
 * Process OCR for a receipt. Extracts text/data from the stored image.
 *
 * Cost/privacy controls (§15):
 *  - privacy mode → local stub only; the image never reaches a provider (AI-01).
 *  - online path → per-tenant daily budget enforced before any provider call
 *    (AI-02), so a rejected request leaves the receipt PENDING, not FAILED.
 *  - provider attempts are recorded on AiGeneration (AI-03); the prompt field
 *    holds a small descriptor — never the image bytes.
 */
export async function processReceiptOcr(
  businessId: string,
  receiptId: string,
  opts: { userId?: string } = {},
): Promise<ReceiptDto> {
  const receipt = await db.receipt.findFirst({
    where: { id: receiptId, businessId },
  });
  if (!receipt) throw new ApiError("Receipt not found", 404);

  if (receipt.ocrStatus === "COMPLETE") {
    return serializeReceipt(receipt);
  }

  const settings = await db.businessSettings.findUnique({
    where: { businessId },
    select: { aiPrivacyMode: true },
  });
  const privacyMode = settings?.aiPrivacyMode ?? false;

  const { assertAiDailyQuota, recordAiGeneration, aiModelName } = await import("@/server/ai/service");
  const { isAiConfigured } = await import("@/lib/env");

  // Free path: privacy mode or no provider configured — no image leaves the
  // machine, so neither quota nor audit recording applies.
  if (privacyMode || !isAiConfigured()) {
    const stub: OcrResult = privacyMode
      ? { rawText: "[Privacy mode is on — OCR disabled, manual review required.]" }
      : await processOcrInternal(receiptId, receipt.imagePath);
    const updated = await db.receipt.update({
      where: { id: receiptId },
      data: { ocrStatus: "COMPLETE", ocrResultJson: JSON.stringify(stub) },
    });
    return serializeReceipt(updated);
  }

  // Online path — enforce the daily budget BEFORE flipping to PROCESSING, so
  // a quota rejection leaves the receipt PENDING for a later retry.
  await assertAiDailyQuota(businessId, { userId: opts.userId });

  // Mark as processing
  await db.receipt.update({
    where: { id: receiptId },
    data: { ocrStatus: "PROCESSING" },
  });

  const promptDescriptor = JSON.stringify({ kind: "receipt-ocr", receiptId });

  try {
    const result = await processOcrInternal(receiptId, receipt.imagePath);

    await recordAiGeneration({
      businessId,
      userId: opts.userId ?? "system",
      type: "RECEIPT_OCR",
      model: aiModelName(),
      prompt: promptDescriptor,
      validated: JSON.stringify(result).slice(0, 200_000),
      status: "SUCCESS",
    });

    const updated = await db.receipt.update({
      where: { id: receiptId },
      data: {
        ocrStatus: "COMPLETE",
        ocrResultJson: JSON.stringify(result),
      },
    });

    return serializeReceipt(updated);
  } catch (e) {
    await recordAiGeneration({
      businessId,
      userId: opts.userId ?? "system",
      type: "RECEIPT_OCR",
      model: aiModelName(),
      prompt: promptDescriptor,
      status: "MODEL_ERROR",
      errorCode: "ocr_failed",
    });

    const updated = await db.receipt.update({
      where: { id: receiptId },
      data: {
        ocrStatus: "FAILED",
        ocrError: e instanceof Error ? e.message : "Unknown OCR error",
      },
    });
    return serializeReceipt(updated);
  }
}

/**
 * Match a receipt to an expense. Links the receipt to the expense and
 * copies the receipt path to the expense record.
 */
export async function matchReceiptToExpense(
  businessId: string,
  receiptId: string,
  expenseId: string,
): Promise<ReceiptDto> {
  const receipt = await db.receipt.findFirst({
    where: { id: receiptId, businessId },
  });
  if (!receipt) throw new ApiError("Receipt not found", 404);

  const expense = await db.businessExpense.findFirst({
    where: { id: expenseId, businessId },
  });
  if (!expense) throw new ApiError("Expense not found", 404);

  // Auto-apply VAT from the receipt's OCR extraction when the expense has
  // no VAT of its own yet. deriveExpenseVat snaps to standard UK rates
  // (20%/5%) only, and is a no-op for anything it can't confidently parse.
  let vatUpdate: {
    vatRateBp: number;
    vatAmountPence: bigint;
    isVatReclaimable: boolean;
  } | null = null;
  if (expense.vatRateBp === null && receipt.ocrStatus === "COMPLETE" && receipt.ocrResultJson) {
    try {
      const ocr = JSON.parse(receipt.ocrResultJson) as {
        totalPence?: number | null;
        vatPence?: number | null;
      };
      const derived =
        ocr.totalPence && ocr.vatPence
          ? deriveExpenseVat(ocr.totalPence, ocr.vatPence)
          : null;
      if (derived) {
        vatUpdate = {
          vatRateBp: derived.vatRateBp,
          vatAmountPence: BigInt(derived.vatAmountPence),
          isVatReclaimable: true,
        };
      }
    } catch {
      // Malformed OCR JSON — skip auto-fill, still link the receipt.
    }
  }

  const updated = await db.$transaction(async (tx) => {
    const r = await tx.receipt.update({
      where: { id: receiptId },
      data: { expenseId },
    });

    // Also update the expense's legacy receiptPath for backwards compat
    await tx.businessExpense.update({
      where: { id: expenseId },
      data: { receiptPath: receipt.imagePath, ...(vatUpdate ?? {}) },
    });

    return r;
  });

  return serializeReceipt(updated);
}

/**
 * Get a single receipt by ID (tenant-scoped).
 */
export async function getReceipt(
  ownerId: string,
  businessId: string,
  receiptId: string,
): Promise<ReceiptDto> {

  const receipt = await db.receipt.findFirst({
    where: { id: receiptId, businessId },
  });
  if (!receipt) throw new ApiError("Receipt not found", 404);

  return serializeReceipt(receipt);
}

/**
 * List receipts for a business, optionally filtered by OCR status.
 */
export async function listReceipts(
  ownerId: string,
  businessId: string,
  opts?: { ocrStatus?: string },
): Promise<ReceiptDto[]> {

  const where: Record<string, unknown> = { businessId };
  if (opts?.ocrStatus) {
    where.ocrStatus = opts.ocrStatus;
  }

  const rows = await db.receipt.findMany({
    where,
    orderBy: { createdAt: "desc" },
  });

  return rows.map(serializeReceipt);
}

/**
 * Delete a receipt and its file from storage.
 */
export async function deleteReceipt(
  ownerId: string,
  businessId: string,
  receiptId: string,
): Promise<void> {

  const receipt = await db.receipt.findFirst({
    where: { id: receiptId, businessId },
  });
  if (!receipt) throw new ApiError("Receipt not found", 404);

  // Delete DB record first, then file — prevents orphaned DB rows if file delete fails
  await db.receipt.delete({ where: { id: receiptId } });
  await deleteAttachmentFile(receipt.imagePath).catch((e) => log("warn", "fire_and_forget.receipt_file_delete_failed", { error: e instanceof Error ? e.message : String(e) }));
}

/**
 * Get unmatched receipts (not linked to any expense).
 */
export async function getUnmatchedReceipts(
  businessId: string,
): Promise<ReceiptDto[]> {
  const rows = await db.receipt.findMany({
    where: { businessId, expenseId: null },
    orderBy: { createdAt: "desc" },
  });

  return rows.map(serializeReceipt);
}
