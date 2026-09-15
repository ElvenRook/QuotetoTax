import "server-only";

import { db } from "@/server/db";
import { encrypt, decrypt } from "@/server/oauth";
import { log } from "@/lib/log";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SmsConfigInput {
  provider: string;   // "twilio" | "http"
  accountSid: string;  // Twilio Account SID or HTTP URL
  authToken: string;   // Twilio Auth Token or HTTP Bearer token
  fromNumber: string;  // E.164 phone number (Twilio) or empty (HTTP)
}

export interface SmsConfigRecord {
  id: string;
  businessId: string;
  provider: string;
  accountSid: string;
  authToken: string;
  fromNumber: string;
  createdAt: Date;
  updatedAt: Date;
}

/** Safe output — secrets masked, never returned raw to the client. */
export interface SmsConfigSafe {
  id: string;
  provider: string;
  hasAccountSid: boolean;
  hasAuthToken: boolean;
  fromNumber: string;
  updatedAt: Date;
}

// ---------------------------------------------------------------------------
// CRUD
// ---------------------------------------------------------------------------

/**
 * Upsert (create or update) SMS config for a business.
 * Encrypts accountSid and authToken before storing.
 */
export async function upsertSmsConfig(
  businessId: string,
  input: SmsConfigInput,
): Promise<SmsConfigRecord> {
  const encryptedAccountSid = encrypt(input.accountSid);
  const encryptedAuthToken = encrypt(input.authToken);

  const record = await db.smsConfig.upsert({
    where: { businessId },
    create: {
      businessId,
      provider: input.provider,
      accountSid: encryptedAccountSid,
      authToken: encryptedAuthToken,
      fromNumber: input.fromNumber,
    },
    update: {
      provider: input.provider,
      accountSid: encryptedAccountSid,
      authToken: encryptedAuthToken,
      fromNumber: input.fromNumber,
    },
  });

  log("info", "sms.config.upserted", { businessId, provider: input.provider });
  return record;
}

/**
 * Get decrypted SMS config for a business.
 * Returns null if not configured.
 */
export async function getSmsConfig(
  businessId: string,
): Promise<SmsConfigRecord | null> {
  const record = await db.smsConfig.findUnique({
    where: { businessId },
  });

  if (!record) return null;

  return {
    ...record,
    accountSid: decrypt(record.accountSid),
    authToken: decrypt(record.authToken),
  };
}

/**
 * Get SMS config safe output (secrets masked) for the client.
 */
export async function getSmsConfigSafe(
  businessId: string,
): Promise<SmsConfigSafe | null> {
  const record = await db.smsConfig.findUnique({
    where: { businessId },
  });

  if (!record) return null;

  return {
    id: record.id,
    provider: record.provider,
    hasAccountSid: record.accountSid.length > 0,
    hasAuthToken: record.authToken.length > 0,
    fromNumber: record.fromNumber,
    updatedAt: record.updatedAt,
  };
}

/**
 * Delete SMS config for a business.
 */
export async function deleteSmsConfig(
  businessId: string,
): Promise<boolean> {
  const result = await db.smsConfig.deleteMany({
    where: { businessId },
  });

  if (result.count > 0) {
    log("info", "sms.config.deleted", { businessId });
  }

  return result.count > 0;
}
