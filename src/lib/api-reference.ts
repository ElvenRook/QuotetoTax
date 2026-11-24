/**
 * Single source of truth for the public API documentation.
 *
 * Three consumers, kept in sync by construction:
 *   - /docs/api            (human-readable page, src/app/docs/api/page.tsx)
 *   - /api/openapi.json    (machine-readable OpenAPI 3.1, generated from this)
 *   - tests/unit/api-reference.test.ts (drift guard vs src/app/api/v1/**)
 *
 * If you add a route, param or scope, add it HERE first.
 */

export const API_VERSION = "v1";
export const API_BASE_PATH = "/api/v1";

/** Per-key request budget — mirrored by V1_RATE_LIMIT in src/app/api/v1/auth.ts (test-enforced). */
export const API_RATE_LIMIT = { limit: 120, windowSeconds: 60 } as const;

/** Key creation limit (per member, per minute) — enforced in /api/api-keys. */
export const KEY_CREATE_RATE_LIMIT = { limit: 5, windowSeconds: 60 } as const;

/** Allowlisted scopes a key can carry (AP-05: no wildcards). */
export const API_KEY_SCOPES = ["read:quotes", "read:invoices", "read:clients"] as const;
export type ApiScope = (typeof API_KEY_SCOPES)[number];

export const API_KEY_PREFIX = "qm_live_";
/** Max page size accepted by every list endpoint. */
export const MAX_PAGE_LIMIT = 100;
export const DEFAULT_PAGE_LIMIT = 50;

export interface ApiParam {
  name: string;
  in: "query" | "path";
  required?: boolean;
  description: string;
  /** OpenAPI-ish type string. */
  type: "string" | "integer";
  example?: string;
}

export interface ApiEndpoint {
  method: "GET";
  /** Path including API_BASE_PATH. */
  path: string;
  summary: string;
  description: string;
  /** Required scope, or null when the endpoint needs no key (health). */
  scope: ApiScope | null;
  params: ApiParam[];
  /** Sample success payload (the `data` wrapper already unwrapped). */
  responseExample: Record<string, unknown>;
}

export const API_ENDPOINTS: ApiEndpoint[] = [
  {
    method: "GET",
    path: `${API_BASE_PATH}/health`,
    summary: "Health check",
    description:
      "Liveness probe: 200 when the database is reachable, 503 when it is not. No authentication, no rate limit.",
    scope: null,
    params: [],
    responseExample: { status: "ok", db: "up", timestamp: "2026-11-23T12:00:00.000Z" },
  },
  {
    method: "GET",
    path: `${API_BASE_PATH}/clients`,
    summary: "List clients",
    description: "Paginated list of the API key's own business clients, newest first.",
    scope: "read:clients",
    params: [
      { name: "limit", in: "query", description: `Page size (max ${MAX_PAGE_LIMIT}).`, type: "integer", example: "50" },
      { name: "cursor", in: "query", description: "Opaque cursor from the previous page's nextCursor.", type: "string" },
    ],
    responseExample: {
      items: [
        {
          id: "clx123",
          name: "Jane Smith",
          companyName: "Smith & Co",
          email: "jane@example.com",
          phone: "+44 7700 900000",
          address: "1 High Street, London, London, SW1A 1AA",
          createdAt: "2026-09-01T09:00:00.000Z",
        },
      ],
      nextCursor: null,
    },
  },
  {
    method: "GET",
    path: `${API_BASE_PATH}/clients/{id}`,
    summary: "Get a client",
    description: "Full detail for one client. Returns 404 for an unknown id or another tenant's client.",
    scope: "read:clients",
    params: [{ name: "id", in: "path", required: true, description: "Client id.", type: "string", example: "clx123" }],
    responseExample: {
      id: "clx123",
      name: "Jane Smith",
      companyName: "Smith & Co",
      email: "jane@example.com",
      phone: "+44 7700 900000",
      mobile: null,
      address: { line1: "1 High Street", line2: null, city: "London", county: null, postcode: "SW1A 1AA" },
      vatNumber: "GB123456789",
      notes: null,
      createdAt: "2026-09-01T09:00:00.000Z",
      updatedAt: "2026-09-02T10:00:00.000Z",
    },
  },
  {
    method: "GET",
    path: `${API_BASE_PATH}/quotations`,
    summary: "List quotations",
    description: "Paginated list of quotations, optionally filtered by status.",
    scope: "read:quotes",
    params: [
      { name: "limit", in: "query", description: `Page size (max ${MAX_PAGE_LIMIT}).`, type: "integer", example: "50" },
      { name: "cursor", in: "query", description: "Opaque cursor from the previous page's nextCursor.", type: "string" },
      { name: "status", in: "query", description: "Filter by status (DRAFT, SENT, ACCEPTED, REJECTED, ARCHIVED).", type: "string", example: "SENT" },
    ],
    responseExample: {
      items: [
        {
          id: "qtx123",
          quoteNumber: "QT-00001-2026",
          status: "SENT",
          title: "Kitchen refurbishment",
          clientName: "Jane Smith",
          grandTotalPence: 125000,
          createdAt: "2026-10-05T08:30:00.000Z",
        },
      ],
      nextCursor: null,
    },
  },
  {
    method: "GET",
    path: `${API_BASE_PATH}/invoices`,
    summary: "List invoices",
    description: "Paginated list of invoices, optionally filtered by status.",
    scope: "read:invoices",
    params: [
      { name: "limit", in: "query", description: `Page size (max ${MAX_PAGE_LIMIT}).`, type: "integer", example: "50" },
      { name: "cursor", in: "query", description: "Opaque cursor from the previous page's nextCursor.", type: "string" },
      { name: "status", in: "query", description: "Filter by status (DRAFT, SENT, PAID, VOID, OVERDUE…).", type: "string", example: "SENT" },
    ],
    responseExample: {
      items: [
        {
          id: "inv123",
          invoiceNumber: "INV-00001-2026",
          status: "SENT",
          type: "STANDARD",
          clientName: "Jane Smith",
          grandTotalPence: 150000,
          issuedAt: "2026-10-06T09:00:00.000Z",
          createdAt: "2026-10-06T09:00:00.000Z",
        },
      ],
      nextCursor: null,
    },
  },
];

/** Error codes the API can return in { error: { message, code, details? } }. */
export const API_ERROR_CODES: Array<{ status: number; code: string; when: string }> = [
  { status: 400, code: "bad_request", when: "Malformed request (generic fallback)." },
  { status: 401, code: "missing_authorization", when: "No Authorization header, or it isn't a Bearer token." },
  { status: 401, code: "invalid_api_key", when: "Unknown, revoked or expired key." },
  { status: 403, code: "insufficient_scope", when: "The key is valid but lacks the required scope." },
  { status: 404, code: "not_found", when: "No such resource in this business (also used for other tenants' rows)." },
  { status: 422, code: "invalid_input", when: "Request body failed validation." },
  { status: 429, code: "rate_limited", when: "Per-key budget exhausted — retry after the Retry-After header." },
  { status: 500, code: "internal_error", when: "Unexpected server error." },
];

/** cURL example shown on the docs page (origin-less so it works anywhere). */
export const API_CURL_EXAMPLE = `curl -H "Authorization: Bearer ${API_KEY_PREFIX}xxxx" \\
  "https://your-domain.example${API_BASE_PATH}/clients?limit=10"`;
