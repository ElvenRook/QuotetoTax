import { NextResponse } from "next/server";
import {
  API_BASE_PATH,
  API_ENDPOINTS,
  API_ERROR_CODES,
  API_RATE_LIMIT,
  API_VERSION,
  DEFAULT_PAGE_LIMIT,
  MAX_PAGE_LIMIT,
} from "@/lib/api-reference";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * OpenAPI 3.1 description of /api/v1, generated from src/lib/api-reference.ts
 * (the same source that renders /docs/api) so spec and prose cannot drift.
 */
export async function GET() {
  const paths: Record<string, Record<string, unknown>> = {};

  for (const ep of API_ENDPOINTS) {
    const openApiPath = ep.path.replace(API_BASE_PATH, "");
    const parameters = ep.params.map((p) => ({
      name: p.name,
      in: p.in,
      required: p.in === "path" ? true : (p.required ?? false),
      description: p.description,
      schema:
        p.type === "integer"
          ? { type: "integer", minimum: 1, maximum: MAX_PAGE_LIMIT, default: DEFAULT_PAGE_LIMIT }
          : { type: "string" },
      ...(p.example ? { example: p.example } : {}),
    }));

    paths[openApiPath] = {
      get: {
        summary: ep.summary,
        description: ep.description,
        operationId: `${ep.method}_${openApiPath.replace(/[^a-zA-Z0-9]+/g, "_")}`,
        security: ep.scope ? [{ bearerAuth: [ep.scope] }] : [],
        ...(ep.scope ? { "x-required-scope": ep.scope } : {}),
        parameters,
        responses: {
          "200": {
            description: "Success",
            headers: {
              "X-RateLimit-Limit": { description: "Requests allowed per window.", schema: { type: "integer" } },
              "X-RateLimit-Remaining": { description: "Requests left in this window.", schema: { type: "integer" } },
              "X-RateLimit-Reset": { description: "Seconds until the window resets.", schema: { type: "integer" } },
              "Cache-Control": { description: "Always no-store.", schema: { type: "string" } },
            },
            content: { "application/json": { schema: { $ref: "#/components/schemas/SuccessEnvelope" } } },
          },
          ...Object.fromEntries(
            // One response per STATUS — several codes can share a status (401).
            // Unauthenticated endpoints (health) never return 4xx.
            [...new Set(
              API_ERROR_CODES.filter((e) => (ep.scope ? e.status >= 400 : e.status >= 500)).map((e) => e.status),
            )].map((status) => {
              const forStatus = API_ERROR_CODES.filter((e) => e.status === status);
              return [
                String(status),
                {
                  description: forStatus.map((e) => `\`${e.code}\`: ${e.when}`).join(" "),
                  ...(status === 401 || status === 403
                    ? { headers: { "WWW-Authenticate": { description: "RFC 6750 challenge.", schema: { type: "string" } } } }
                    : {}),
                  ...(status === 429
                    ? { headers: { "Retry-After": { description: "Seconds to wait.", schema: { type: "integer" } } } }
                    : {}),
                  content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorEnvelope" } } },
                },
              ];
            }),
          ),
          // Health reports the database as degraded rather than erroring.
          ...(ep.scope ? {} : { "503": { description: "Database unreachable (status degraded)." } }),
        },
      },
    };
  }

  const spec = {
    openapi: "3.1.0",
    info: {
      title: "QuotetoTax API",
      version: API_VERSION,
      description:
        "Read-only REST API. Amounts are integer pence. Keys are per-business and scoped; server-to-server only (no CORS).",
    },
    servers: [{ url: API_BASE_PATH }],
    paths,
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          description: `API key issued in Settings → API keys (prefix ${"qm_live_"}).`,
        },
      },
      schemas: {
        SuccessEnvelope: {
          type: "object",
          required: ["data"],
          properties: { data: { description: "Endpoint-specific payload." } },
        },
        ErrorEnvelope: {
          type: "object",
          required: ["error"],
          properties: {
            error: {
              type: "object",
              required: ["message", "code"],
              properties: {
                message: { type: "string" },
                code: { type: "string", enum: API_ERROR_CODES.map((e) => e.code) },
                details: { description: "Optional field-level validation details." },
              },
            },
          },
        },
      },
    },
    "x-rate-limit": {
      perKey: `${API_RATE_LIMIT.limit} requests / ${API_RATE_LIMIT.windowSeconds}s`,
      headers: ["X-RateLimit-Limit", "X-RateLimit-Remaining", "X-RateLimit-Reset", "Retry-After"],
    },
  };

  return NextResponse.json(spec, {
    headers: { "Cache-Control": "public, max-age=300, must-revalidate" },
  });
}
