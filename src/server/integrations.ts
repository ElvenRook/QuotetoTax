import "server-only";

import { db } from "@/server/db";
import { encrypt, decrypt, type OAuthProvider } from "@/server/oauth";
import { log } from "@/lib/log";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type { OAuthProvider };

export interface IntegrationConfigInput {
  clientId: string;
  clientSecret: string;
  redirectUri?: string;
  environment?: string;
}

export interface IntegrationConfigRecord {
  id: string;
  businessId: string;
  provider: OAuthProvider;
  clientId: string;
  clientSecret: string;
  redirectUri: string | null;
  environment: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Safe output — secrets masked, never returned raw to the client. */
export interface IntegrationConfigSafe {
  id: string;
  provider: OAuthProvider;
  hasClientId: boolean;
  hasClientSecret: boolean;
  redirectUri: string | null;
  environment: string | null;
  updatedAt: Date;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const VALID_PROVIDERS: OAuthProvider[] = ["xero", "quickbooks", "freeagent"];

export function isValidProvider(provider: string): provider is OAuthProvider {
  return (VALID_PROVIDERS as string[]).includes(provider);
}

// ---------------------------------------------------------------------------
// CRUD
// ---------------------------------------------------------------------------

/**
 * Upsert (create or update) an integration config for a business + provider.
 * Encrypts clientId and clientSecret before storing.
 */
export async function upsertIntegrationConfig(
  businessId: string,
  provider: OAuthProvider,
  input: IntegrationConfigInput,
): Promise<IntegrationConfigRecord> {
  const encryptedClientId = encrypt(input.clientId);
  const encryptedClientSecret = encrypt(input.clientSecret);

  const record = await db.integrationConfig.upsert({
    where: {
      businessId_provider: { businessId, provider },
    },
    create: {
      businessId,
      provider,
      clientId: encryptedClientId,
      clientSecret: encryptedClientSecret,
      redirectUri: input.redirectUri ?? null,
      environment: input.environment ?? null,
    },
    update: {
      clientId: encryptedClientId,
      clientSecret: encryptedClientSecret,
      redirectUri: input.redirectUri ?? null,
      environment: input.environment ?? null,
    },
  });

  log("info", "integration.config.upserted", { businessId, provider });
  return { ...record, provider: record.provider as OAuthProvider };
}

/**
 * Get a decrypted integration config for a business + provider.
 * Returns null if not configured.
 */
export async function getIntegrationConfig(
  businessId: string,
  provider: OAuthProvider,
): Promise<IntegrationConfigRecord | null> {
  const record = await db.integrationConfig.findUnique({
    where: {
      businessId_provider: { businessId, provider },
    },
  });

  if (!record) return null;

  return {
    ...record,
    provider: record.provider as OAuthProvider,
    clientId: decrypt(record.clientId),
    clientSecret: decrypt(record.clientSecret),
  };
}

/**
 * Get all integration configs for a business (secrets masked).
 * Safe to send to the client.
 */
export async function getIntegrationConfigs(
  businessId: string,
): Promise<IntegrationConfigSafe[]> {
  const records = await db.integrationConfig.findMany({
    where: { businessId },
  });

  return records.map((r) => ({
    id: r.id,
    provider: r.provider as OAuthProvider,
    hasClientId: r.clientId.length > 0,
    hasClientSecret: r.clientSecret.length > 0,
    redirectUri: r.redirectUri,
    environment: r.environment,
    updatedAt: r.updatedAt,
  }));
}

/**
 * Delete an integration config for a business + provider.
 */
export async function deleteIntegrationConfig(
  businessId: string,
  provider: OAuthProvider,
): Promise<boolean> {
  const result = await db.integrationConfig.deleteMany({
    where: { businessId, provider },
  });

  if (result.count > 0) {
    log("info", "integration.config.deleted", { businessId, provider });
  }

  return result.count > 0;
}
