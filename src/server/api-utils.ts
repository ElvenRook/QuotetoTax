import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { ApiError } from "@/server/session";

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

export function handleApiError(e: unknown): NextResponse {
  if (e instanceof ApiError) {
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
  console.error("[api] unhandled error:", e);
  return jsonError("Something went wrong. Please try again.", 500);
}

export async function readJson(req: NextRequest): Promise<Record<string, unknown>> {
  const raw = await req.text();
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new SyntaxError("Bad request body");
  }
}