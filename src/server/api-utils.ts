import "server-only";

import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { ZodError } from "zod";
import { ApiError } from "@/server/errors";
import { captureServerError } from "@/server/error-reporting";
import { log } from "@/lib/log";

export { getClientIp } from "@/server/rate-limit";

const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB

export function jsonOk<T>(data: T, status = 200): NextResponse {
  return NextResponse.json({ ok: true, data }, { status });
}

export function jsonError(message: string, status = 400, details?: unknown): NextResponse {
  return NextResponse.json({ ok: false, error: message, details }, { status });
}

/**
 * Reject with a 504 when `promise` does not settle within `ms`.
 * Used on webhook routes so a hung dependency can never hold a delivery
 * connection open (F-3); providers treat the non-2xx as retryable.
 * The timer is always cleared, so tests don't leak open handles.
 */
export function withTimeout<T>(promise: Promise<T>, ms: number, message = "Processing timed out"): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new ApiError(message, 504)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export async function handleApiError(e: unknown, context: { url?: string; method?: string } = {}): Promise<NextResponse> {
  const h = await headers();
  const requestId = h.get("x-request-id") ?? "-";
  const logFields = (extra: Record<string, unknown> = {}) => ({ requestId, ...extra });
  if (e instanceof ApiError) {
    if (e.status >= 500) {
      log("error", "api.unhandled_api_error", logFields({ error: e.message, status: e.status }));
      captureServerError(e, { requestId, ...context });
    }
    return jsonError(e.message, e.status);
  }
  if (e instanceof ZodError) {
    return jsonError("Invalid input", 400, e.flatten().fieldErrors);
  }
  if (e instanceof SyntaxError) {
    return jsonError("Invalid JSON body", 400);
  }
  // Prisma known request errors — generic messages to avoid leaking implementation details
  const code = (e as { code?: string }).code;
  if (code === "P2002") return jsonError("This record already exists", 409);
  if (code === "P2025") return jsonError("Record not found", 404);
  if (code === "P2003") return jsonError("Related record not found — please check your input and try again.", 400);
  if (code?.startsWith("P20") || code?.startsWith("P3") || code?.startsWith("P6")) {
    log("error", "api.prisma_error", logFields({ code, error: e instanceof Error ? e.message : String(e) }));
    return jsonError("Something went wrong. Please try again.", 500);
  }
  captureServerError(e, { requestId, ...context });
  log("error", "api.unhandled_error", logFields({ error: e instanceof Error ? e.message : String(e) }));
  return jsonError("Something went wrong. Please try again.", 500);
}

/**
 * Read the request body as raw text with the 2 MB streaming guard.
 * Use for webhook signature verification — the signature is computed over the
 * exact bytes, so the body must never be parsed and re-serialised first.
 */
export async function readRawBody(req: NextRequest): Promise<string> {
  const contentLength = Number(req.headers.get("content-length") || "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    throw new ApiError("Request body too large", 413);
  }
  // Use a streaming reader to enforce the size limit before buffering.
  const reader = req.body?.getReader();
  if (reader) {
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.length;
        if (totalBytes > MAX_BODY_BYTES) {
          reader.cancel().catch(() => {});
          throw new ApiError("Request body too large", 413);
        }
        chunks.push(value);
      }
    } catch (e) {
      if (e instanceof ApiError) throw e;
      throw new SyntaxError("Bad request body");
    }
    return new TextDecoder().decode(Buffer.concat(chunks.map((c) => Buffer.from(c))));
  }
  // Fallback for requests without a streaming body (e.g. already buffered)
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) throw new ApiError("Request body too large", 413);
  return raw;
}

export async function readJson(req: NextRequest): Promise<Record<string, unknown>> {
  const raw = await readRawBody(req);
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new SyntaxError("Bad request body");
  }
}

/**
 * Guard multipart uploads BEFORE `req.formData()` buffers the whole body (IV-04).
 * Returns a ready-to-send error response, or null when the request may proceed:
 * - 411 when the client didn't declare a Content-Length (can't pre-check —
 *   browsers always set it for FormData, so this only catches odd clients)
 * - 413 when the declared length exceeds maxBytes
 *
 * Callers must still re-check file.size / buffered length afterwards —
 * Content-Length is advisory; the post-read check is the source of truth.
 */
export function requireContentLength(req: Pick<NextRequest, "headers">, maxBytes: number): NextResponse | null {
  const raw = req.headers.get("content-length");
  if (!raw) return jsonError("Length Required", 411);
  const n = Number(raw);
  if (!Number.isFinite(n) || n > maxBytes) return jsonError("Request body too large", 413);
  return null;
}