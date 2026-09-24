import { NextRequest, NextResponse } from "next/server";
import { validateApiKey } from "@/server/api-keys";

/**
 * Authenticate an API key from the Authorization header.
 * Format: "Bearer qm_live_xxxx"
 * Returns { businessId, scopes } or throws.
 */
export async function authenticateApiKey(req: NextRequest): Promise<{
  businessId: string;
  scopes: string[];
  keyId: string;
}> {
  const authHeader = req.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    throw new ApiKeyAuthError("Missing or invalid Authorization header");
  }

  const key = authHeader.substring(7).trim();
  if (!key) {
    throw new ApiKeyAuthError("Empty API key");
  }

  try {
    return await validateApiKey(key);
  } catch {
    throw new ApiKeyAuthError("Invalid or expired API key");
  }
}

/**
 * Check if the API key has a required scope.
 * AP-05: removed `*` super-scope — keys only carry explicit allowlisted scopes.
 */
export function requireScope(scopes: string[], required: string): void {
  if (!scopes.includes(required)) {
    throw new ApiKeyAuthError(`Insufficient scope. Required: ${required}`);
  }
}

export class ApiKeyAuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.name = "ApiKeyAuthError";
    this.status = status;
  }
}

/** JSON response helpers for /v1/ routes. */
export function v1Ok(data: unknown, status = 200) {
  return NextResponse.json({ data }, { status });
}

export function v1Error(message: string, status = 400, details?: unknown) {
  return NextResponse.json(
    { error: { message, details } },
    { status },
  );
}
