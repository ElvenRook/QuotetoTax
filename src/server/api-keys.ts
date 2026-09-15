import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { log } from "@/lib/log";
import { createHash, randomBytes } from "crypto";

// ---------------------------------------------------------------------------
// API Keys — generate, validate, rotate, revoke
// ---------------------------------------------------------------------------

export interface ApiKeyDto {
  id: string;
  businessId: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

/** The full key is shown once at creation — format: qm_live_{random} */
const KEY_PREFIX = "qm_live_";

function hashKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

function generateKey(): string {
  const bytes = randomBytes(32);
  return KEY_PREFIX + bytes.toString("base64url");
}

function parseScopes(json: string): string[] {
  try {
    return JSON.parse(json) as string[];
  } catch {
    return [];
  }
}

function serializeApiKey(row: {
  id: string;
  businessId: string;
  name: string;
  keyPrefix: string;
  scopes: string;
  expiresAt: Date | null;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}): ApiKeyDto {
  return {
    id: row.id,
    businessId: row.businessId,
    name: row.name,
    keyPrefix: row.keyPrefix,
    scopes: parseScopes(row.scopes),
    expiresAt: row.expiresAt?.toISOString() ?? null,
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    revokedAt: row.revokedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Create a new API key. Returns the full key (shown once). */
export async function createApiKey(
  businessId: string,
  name: string,
  scopes: string[],
  expiresAt?: Date | null,
): Promise<{ key: string; apiKey: ApiKeyDto }> {
  if (!name?.trim()) throw new ApiError("API key name is required", 400);
  if (scopes.length === 0) throw new ApiError("At least one scope is required", 400);

  const key = generateKey();
  const keyHash = hashKey(key);
  const keyPrefix = key.substring(0, 11); // "qm_live_" + first 4 chars

  const row = await db.apiKey.create({
    data: {
      businessId,
      name: name.trim(),
      keyHash,
      keyPrefix,
      scopes: JSON.stringify(scopes),
      expiresAt: expiresAt ?? null,
    },
  });

  log("info", "api_key.created", { apiKeyId: row.id, businessId, name: row.name, scopes });
  return { key, apiKey: serializeApiKey(row) };
}

/** Validate an API key and return its metadata. */
export async function validateApiKey(key: string): Promise<{ businessId: string; scopes: string[]; keyId: string }> {
  if (!key?.startsWith(KEY_PREFIX)) throw new ApiError("Invalid API key", 401);

  const keyHash = hashKey(key);
  const row = await db.apiKey.findUnique({ where: { keyHash } });

  if (!row) throw new ApiError("Invalid API key", 401);
  if (row.revokedAt) throw new ApiError("API key has been revoked", 401);
  if (row.expiresAt && row.expiresAt < new Date()) throw new ApiError("API key has expired", 401);

  // Update last used timestamp (fire-and-forget)
  db.apiKey.update({
    where: { id: row.id },
    data: { lastUsedAt: new Date() },
  }).catch(() => {});

  return {
    businessId: row.businessId,
    scopes: parseScopes(row.scopes),
    keyId: row.id,
  };
}

/** List API keys for a business (without the hashes). */
export async function listApiKeys(businessId: string): Promise<ApiKeyDto[]> {
  const rows = await db.apiKey.findMany({
    where: { businessId },
    orderBy: { createdAt: "desc" },
  });
  return rows.map(serializeApiKey);
}

/** Revoke an API key. */
export async function revokeApiKey(businessId: string, id: string): Promise<void> {
  const row = await db.apiKey.findFirst({ where: { id, businessId } });
  if (!row) throw new ApiError("API key not found", 404);
  if (row.revokedAt) throw new ApiError("API key is already revoked", 400);

  await db.apiKey.update({
    where: { id },
    data: { revokedAt: new Date() },
  });

  log("info", "api_key.revoked", { apiKeyId: id, businessId });
}

/** Delete an API key permanently. */
export async function deleteApiKey(businessId: string, id: string): Promise<void> {
  const row = await db.apiKey.findFirst({ where: { id, businessId } });
  if (!row) throw new ApiError("API key not found", 404);

  await db.apiKey.delete({ where: { id } });
  log("info", "api_key.deleted", { apiKeyId: id, businessId });
}

/** Check if a business has a specific scope on any active API key. */
export async function hasScope(businessId: string, scope: string): Promise<boolean> {
  const keys = await db.apiKey.findMany({
    where: {
      businessId,
      revokedAt: null,
      OR: [
        { expiresAt: null },
        { expiresAt: { gt: new Date() } },
      ],
    },
    select: { scopes: true },
  });
  return keys.some((k) => {
    const parsed = parseScopes(k.scopes);
    return parsed.includes(scope) || parsed.includes("*");
  });
}
