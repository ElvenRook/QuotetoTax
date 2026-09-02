import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { getBusinessIdForOwner } from "@/server/businesses";
import { saveAttachmentFile, deleteAttachmentFile } from "@/server/storage";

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

export function sniffMimeType(buffer: Buffer): string | null {
  const sig = buffer.subarray(0, 8).toString("hex");
  if (sig.startsWith("89504e470d0a1a0a")) return "image/png";
  if (sig.startsWith("ffd8ff")) return "image/jpeg";
  if (sig.startsWith("52494646")) return "image/webp";
  if (sig.startsWith("255044462d")) return "application/pdf";
  return null;
}

// ---------------------------------------------------------------------------
// OCR stub — deterministic offline extraction
// ---------------------------------------------------------------------------

/**
 * Placeholder OCR processor. In production this would call an AI vision API.
 * For now it returns a minimal stub so the upload→process→match flow works
 * end-to-end without external dependencies.
 */
async function processOcrInternal(
  _receiptId: string,
  _imagePath: string,
): Promise<OcrResult> {
  // TODO: Integrate real OCR (AI vision API or third-party service).
  // For now, return a stub indicating manual review needed.
  return {
    rawText: "[OCR not configured — manual review required]",
  };
}

// ---------------------------------------------------------------------------
// DAO — tenant-scoped by businessId (resolved from ownerId)
// ---------------------------------------------------------------------------

/**
 * Upload a receipt image. Stores the file and creates a Receipt record.
 */
export async function uploadReceipt(
  ownerId: string,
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

  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

  // If linking to an expense, verify it belongs to this business
  if (expenseId) {
    const expense = await db.businessExpense.findFirst({
      where: { id: expenseId, businessId },
    });
    if (!expense) throw new ApiError("Expense not found", 404);
  }

  const relPath = await saveAttachmentFile(businessId, "receipts", filename, buffer);

  const receipt = await db.receipt.create({
    data: {
      businessId,
      expenseId: expenseId ?? null,
      imagePath: relPath,
      originalFilename: filename,
      mimeType: sniffedType,
      sizeBytes: buffer.length,
      ocrStatus: "PENDING",
    },
  });

  return serializeReceipt(receipt);
}

/**
 * Process OCR for a receipt. Extracts text/data from the stored image.
 */
export async function processReceiptOcr(
  ownerId: string,
  receiptId: string,
): Promise<ReceiptDto> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

  const receipt = await db.receipt.findFirst({
    where: { id: receiptId, businessId },
  });
  if (!receipt) throw new ApiError("Receipt not found", 404);

  if (receipt.ocrStatus === "COMPLETE") {
    return serializeReceipt(receipt);
  }

  // Mark as processing
  await db.receipt.update({
    where: { id: receiptId },
    data: { ocrStatus: "PROCESSING" },
  });

  try {
    const result = await processOcrInternal(receiptId, receipt.imagePath);

    const updated = await db.receipt.update({
      where: { id: receiptId },
      data: {
        ocrStatus: "COMPLETE",
        ocrResultJson: JSON.stringify(result),
      },
    });

    return serializeReceipt(updated);
  } catch (e) {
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
  ownerId: string,
  receiptId: string,
  expenseId: string,
): Promise<ReceiptDto> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

  const receipt = await db.receipt.findFirst({
    where: { id: receiptId, businessId },
  });
  if (!receipt) throw new ApiError("Receipt not found", 404);

  const expense = await db.businessExpense.findFirst({
    where: { id: expenseId, businessId },
  });
  if (!expense) throw new ApiError("Expense not found", 404);

  const updated = await db.receipt.update({
    where: { id: receiptId },
    data: { expenseId },
  });

  // Also update the expense's legacy receiptPath for backwards compat
  await db.businessExpense.update({
    where: { id: expenseId },
    data: { receiptPath: receipt.imagePath },
  });

  return serializeReceipt(updated);
}

/**
 * Get a single receipt by ID (tenant-scoped).
 */
export async function getReceipt(
  ownerId: string,
  receiptId: string,
): Promise<ReceiptDto> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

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
  opts?: { ocrStatus?: string },
): Promise<ReceiptDto[]> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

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
  receiptId: string,
): Promise<void> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

  const receipt = await db.receipt.findFirst({
    where: { id: receiptId, businessId },
  });
  if (!receipt) throw new ApiError("Receipt not found", 404);

  // Delete file from storage
  await deleteAttachmentFile(receipt.imagePath).catch(() => {});

  // Delete DB record
  await db.receipt.delete({ where: { id: receiptId } });
}

/**
 * Get unmatched receipts (not linked to any expense).
 */
export async function getUnmatchedReceipts(
  ownerId: string,
): Promise<ReceiptDto[]> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

  const rows = await db.receipt.findMany({
    where: { businessId, expenseId: null },
    orderBy: { createdAt: "desc" },
  });

  return rows.map(serializeReceipt);
}
