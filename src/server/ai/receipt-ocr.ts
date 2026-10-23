import "server-only";

import { readAttachmentFile } from "@/server/storage";
import { chatCompletion } from "@/server/ai/provider";
import { aiReceiptOcrSchema } from "@/server/ai/schemas";
import { isAiConfigured } from "@/lib/env";
import { log } from "@/lib/log";
import type { OcrResult } from "@/server/receipts";

// ---------------------------------------------------------------------------
// Receipt OCR — extract vendor, date, items, VAT, total from receipt images
// ---------------------------------------------------------------------------

const RECEIPT_SYSTEM_PROMPT = `You are a UK receipt and invoice scanning assistant.
Analyse images of receipts, invoices, and bills to extract key financial data.
Rules:
- Only respond with valid JSON. No markdown, no commentary.
- All monetary amounts must be in integer pence (e.g. £12.50 = 1250).
- If a field cannot be determined from the image, omit it (use null/undefined).
- Dates should be in ISO 8601 format (YYYY-MM-DD) when possible, or UK format (DD/MM/YYYY).
- VAT amounts should be extracted separately when visible on the receipt.
- Line items should include description and amount in pence.
- For handwritten or blurry receipts, do your best but omit fields you cannot read with confidence.`;

const RECEIPT_USER_PROMPT = `Extract the following from this receipt or invoice image:
- Vendor/supplier name
- Date of transaction (ISO format preferred)
- Total amount in integer pence (including VAT)
- VAT amount in integer pence (if visible)
- Individual line items with description and amount in pence (if multiple items visible)

Return as JSON matching this structure:
{
  "vendorName": "string or null",
  "date": "YYYY-MM-DD or null",
  "totalPence": 0 or null,
  "vatPence": 0 or null,
  "items": [{ "description": "string", "amountPence": 0 }] or null,
  "rawText": "any additional text visible on the receipt"
}`;

// ---------------------------------------------------------------------------
// Main OCR function
// ---------------------------------------------------------------------------

/**
 * Run AI vision OCR on a receipt image. Returns structured extraction result.
 * Requires AI to be configured (OLLAMA_API_KEY, OPENAI_API_KEY or AI_PROVIDERS).
 */
export async function runReceiptOcr(imagePath: string): Promise<OcrResult> {
  if (!isAiConfigured()) {
    return { rawText: "[OCR not configured — manual review required]" };
  }

  // Read the receipt image bytes
  let buffer: Buffer;
  try {
    buffer = await readAttachmentFile(imagePath);
  } catch (e) {
    log("warn", "receipt_ocr.read_failed", { imagePath, error: e instanceof Error ? e.message : String(e) });
    return { rawText: "[Could not read receipt image — manual review required]" };
  }

  // Detect MIME from the buffer content (don't rely on stored mimeType for processing)
  const { sniffMimeType } = await import("@/lib/sniff");
  let mimeType = sniffMimeType(buffer) ?? "image/jpeg";

  // If PDF, convert to image first (use first page)
  if (mimeType === "application/pdf") {
    try {
      const { convertPdfToImages } = await import("@/server/floor-plans");
      const { firstPage } = await convertPdfToImages(buffer);
      buffer = firstPage;
      mimeType = "image/png";
    } catch (e) {
      log("warn", "receipt_ocr.pdf_convert_failed", { imagePath, error: e instanceof Error ? e.message : String(e) });
      return { rawText: "[Could not convert PDF receipt — manual review required]" };
    }
  }

  // Preprocess for AI: resize if too large, compress to JPEG
  let processed: { buffer: Buffer; mimeType: string };
  try {
    const { preprocessImageForAi } = await import("@/server/floor-plans");
    processed = await preprocessImageForAi(buffer, mimeType);
  } catch (e) {
    log("warn", "receipt_ocr.preprocess_failed", { imagePath, error: e instanceof Error ? e.message : String(e) });
    return { rawText: "[Could not process receipt image — manual review required]" };
  }

  // Build the vision request
  const base64Image = processed.buffer.toString("base64");
  const dataUrl = `data:${processed.mimeType};base64,${base64Image}`;

  let raw: string;
  try {
    raw = await chatCompletion({
      messages: [
        { role: "system", content: RECEIPT_SYSTEM_PROMPT },
        {
          role: "user",
          content: [
            { type: "text", text: RECEIPT_USER_PROMPT },
            { type: "image_url", image_url: { url: dataUrl, detail: "high" } },
          ],
        },
      ],
      responseFormat: "json_object",
      temperature: 0.1,
      maxTokens: 2000,
    });
  } catch (e) {
    log("warn", "receipt_ocr.ai_failed", { imagePath, error: e instanceof Error ? e.message : String(e) });
    throw e; // Let the caller handle the error (sets ocrStatus = FAILED)
  }

  // Parse and validate
  const parsed = parseJsonObject(raw);
  const result = aiReceiptOcrSchema.safeParse(parsed);

  if (!result.success) {
    log("warn", "receipt_ocr.validation_failed", {
      imagePath,
      errors: result.error.issues.map((i) => i.message).join(", "),
    });
    // Return raw text so the user has something to work with
    return { rawText: raw.slice(0, 10_000) };
  }

  const data = result.data;
  return {
    vendorName: data.vendorName ?? undefined,
    date: data.date ?? undefined,
    totalPence: data.totalPence ?? undefined,
    vatPence: data.vatPence ?? undefined,
    items: data.items ?? undefined,
    rawText: data.rawText ?? raw.slice(0, 10_000),
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function parseJsonObject(raw: string): unknown {
  let text = raw.trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced) text = fenced[1].trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start >= 0 && end > start) text = text.slice(start, end + 1);
  return JSON.parse(text);
}
