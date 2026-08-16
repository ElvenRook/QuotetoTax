import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { ZodError } from "zod";
import { ApiError } from "@/server/errors";
import { captureServerError } from "@/server/error-reporting";
import { log } from "@/lib/log";

const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB

export function getClientIp(req: NextRequest): string | null {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim() || null;
  return req.headers.get("x-real-ip") ?? null;
}

export function jsonOk<T>(data: T, status = 200): NextResponse {
  return NextResponse.json({ ok: true, data }, { status });
}

export function jsonError(message: string, status = 400, details?: unknown): NextResponse {
  return NextResponse.json({ ok: false, error: message, details }, { status });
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
  // Prisma known request errors
  const code = (e as { code?: string }).code;
  if (code === "P2002") return jsonError("This record already exists (unique constraint)", 409);
  if (code === "P2025") return jsonError("Record not found", 404);
  captureServerError(e, { requestId, ...context });
  log("error", "api.unhandled_error", logFields({ error: e instanceof Error ? e.message : String(e) }));
  return jsonError("Something went wrong. Please try again.", 500);
}

export async function readJson(req: NextRequest): Promise<Record<string, unknown>> {
  const contentLength = Number(req.headers.get("content-length") || "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    throw new ApiError("Request body too large", 413);
  }
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) throw new ApiError("Request body too large", 413);
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new SyntaxError("Bad request body");
  }
}