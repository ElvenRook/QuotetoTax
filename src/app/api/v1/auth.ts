import { NextRequest, NextResponse } from "next/server";
import { validateApiKey } from "@/server/api-keys";
import { rateLimitCheck, getClientIp } from "@/server/rate-limit";

/**
 * Per-key request budget for /api/v1: 120 requests / minute.
 * Documented on /docs/api and /api/openapi.json — keep the three in sync
 * (tests/unit/api-reference.test.ts asserts it).
 */
export const V1_RATE_LIMIT = { limit: 120, windowMs: 60_000 } as const;

/**
 * RFC 6750 §3 challenge values. A genuine 401 must carry WWW-Authenticate;
 * a 403 (authenticated, wrong scope) carries error="insufficient_scope".
 */
const WWW_AUTHENTICATE: Record<number, string> = {
  401: 'Bearer realm="quotetotax", error="invalid_token"',
  403: 'Bearer realm="quotetotax", error="insufficient_scope"',
};

/**
 * Authenticate an API key from the Authorization header.
 * Format: "Bearer qm_live_xxxx"
 * Returns { businessId, scopes, keyId } or throws ApiKeyAuthError.
 */
export async function authenticateApiKey(req: NextRequest): Promise<{
  businessId: string;
  scopes: string[];
  keyId: string;
}> {
  const authHeader = req.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    throw new ApiKeyAuthError("Missing or invalid Authorization header", 401, "missing_authorization");
  }

  const key = authHeader.substring(7).trim();
  if (!key) {
    throw new ApiKeyAuthError("Empty API key", 401, "missing_authorization");
  }

  try {
    return await validateApiKey(key);
  } catch {
    throw new ApiKeyAuthError("Invalid or expired API key", 401, "invalid_api_key");
  }
}

/**
 * Check if the API key has a required scope.
 * AP-05: removed `*` super-scope — keys only carry explicit allowlisted scopes.
 *
 * Authenticated-but-not-permitted is **403**, not 401 (RFC 9110 §15.5.6):
 * 401 would wrongly imply the credentials themselves were rejected.
 */
export function requireScope(scopes: string[], required: string): void {
  if (!scopes.includes(required)) {
    throw new ApiKeyAuthError(`Insufficient scope. Required: ${required}`, 403, "insufficient_scope");
  }
}

export class ApiKeyAuthError extends Error {
  status: number;
  /** Stable machine-readable code (RFC 9457 spirit) — see error.code in the body. */
  code: string;
  constructor(message: string, status = 401, code = "invalid_api_key") {
    super(message);
    this.name = "ApiKeyAuthError";
    this.status = status;
    this.code = code;
  }
}

/** Headers every /api/v1 response must carry (PII responses are never cacheable). */
function baseHeaders(extra?: Record<string, string>): Record<string, string> {
  return { "Cache-Control": "no-store", ...extra };
}

/** JSON response helpers for /v1/ routes. */
export function v1Ok(data: unknown, status = 200, headers?: Record<string, string>) {
  return NextResponse.json({ data }, { status, headers: baseHeaders(headers) });
}

/** Default error code when the caller does not supply one (see ApiKeyAuthError). */
function defaultErrorCode(status: number): string {
  if (status === 401) return "invalid_api_key";
  if (status === 403) return "insufficient_scope";
  if (status === 404) return "not_found";
  if (status === 429) return "rate_limited";
  if (status >= 500) return "internal_error";
  return "bad_request";
}

export function v1Error(
  message: string,
  status = 400,
  code?: string,
  details?: unknown,
  headers?: Record<string, string>,
) {
  const extra: Record<string, string> = { ...headers };
  const challenge = WWW_AUTHENTICATE[status];
  if (challenge) extra["WWW-Authenticate"] = challenge;
  return NextResponse.json(
    { error: { message, code: code ?? defaultErrorCode(status), ...(details !== undefined ? { details } : {}) } },
    { status, headers: baseHeaders(extra) },
  );
}

/**
 * Per-key fixed-window limiter for /api/v1 — called right after
 * authenticateApiKey so a runaway client cannot reach the database.
 * Returns response headers to merge into the route's success response, or a
 * ready-made 429 response.
 */
export function v1RateLimit(
  keyId: string,
  req: NextRequest,
): { headers: Record<string, string> } | { response: NextResponse } {
  const decision = rateLimitCheck(`v1:${keyId}`, V1_RATE_LIMIT, { ip: getClientIp(req) });
  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(decision.limit),
    "X-RateLimit-Remaining": String(decision.remaining),
    "X-RateLimit-Reset": String(decision.resetAfterSeconds),
  };
  if (!decision.allowed) {
    headers["Retry-After"] = String(decision.resetAfterSeconds);
    return { response: v1Error("Too many requests. Please slow down.", 429, "rate_limited", undefined, headers) };
  }
  return { headers };
}
