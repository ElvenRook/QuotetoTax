import "server-only";

import type { BusinessEmailConfig, EmailProviderKind } from "@prisma/client";

import { db } from "@/server/db";
import { decrypt, encrypt } from "@/server/crypto";
import { log } from "@/lib/log";
import { isInstallerManaged } from "@/lib/env";
import { ALLOWED_MAIL_PORTS } from "@/lib/email-presets";
import { resolveMailHost } from "@/server/network-guard";

// ---------------------------------------------------------------------------
// Per-business mail configuration
// ---------------------------------------------------------------------------

export interface BusinessEmailConfigInput {
  provider: EmailProviderKind;
  enabled?: boolean;
  fromName?: string | null;
  fromEmail: string;
  replyTo?: string | null;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  /** Blank on update = keep the stored password. */
  smtpPass?: string | null;
  imapEnabled: boolean;
  imapHost?: string | null;
  imapPort?: number | null;
  imapSecure?: boolean;
  imapUser?: string | null;
  /** Blank on update = keep the stored password. */
  imapPass?: string | null;
  imapSaveSent?: boolean;
}

/** Decrypted config — server-side only. Never serialise this to a client. */
export interface ResolvedBusinessEmailConfig {
  id: string;
  businessId: string;
  provider: EmailProviderKind;
  enabled: boolean;
  fromName: string | null;
  fromEmail: string;
  replyTo: string | null;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPass: string;
  imapEnabled: boolean;
  imapHost: string | null;
  imapPort: number | null;
  imapSecure: boolean;
  imapUser: string | null;
  imapPass: string | null;
  imapSaveSent: boolean;
  lastVerifiedAt: Date | null;
  lastError: string | null;
  lastErrorAt: Date | null;
  updatedAt: Date;
}

/** Client-safe config: passwords collapse to booleans. */
export interface SafeBusinessEmailConfig {
  configured: true;
  provider: EmailProviderKind;
  enabled: boolean;
  fromName: string;
  fromEmail: string;
  replyTo: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  hasPassword: boolean;
  imapEnabled: boolean;
  imapHost: string;
  imapPort: number | null;
  imapSecure: boolean;
  imapUser: string;
  hasImapPassword: boolean;
  imapSaveSent: boolean;
  lastVerifiedAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
  updatedAt: string;
}

function decryptOrNull(value: string | null): string | null {
  if (!value) return null;
  try {
    return decrypt(value);
  } catch (error) {
    log("error", "email.config.decrypt_failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

function toResolved(record: BusinessEmailConfig): ResolvedBusinessEmailConfig {
  return {
    ...record,
    smtpPass: decryptOrNull(record.smtpPass) ?? "",
    imapPass: decryptOrNull(record.imapPass),
  };
}

export function toSafeConfig(record: BusinessEmailConfig): SafeBusinessEmailConfig {
  return {
    configured: true,
    provider: record.provider,
    enabled: record.enabled,
    fromName: record.fromName ?? "",
    fromEmail: record.fromEmail,
    replyTo: record.replyTo ?? "",
    smtpHost: record.smtpHost,
    smtpPort: record.smtpPort,
    smtpSecure: record.smtpSecure,
    smtpUser: record.smtpUser,
    hasPassword: Boolean(record.smtpPass),
    imapEnabled: record.imapEnabled,
    imapHost: record.imapHost ?? "",
    imapPort: record.imapPort,
    imapSecure: record.imapSecure,
    imapUser: record.imapUser ?? "",
    hasImapPassword: Boolean(record.imapPass),
    imapSaveSent: record.imapSaveSent,
    lastVerifiedAt: record.lastVerifiedAt?.toISOString() ?? null,
    lastError: record.lastError,
    lastErrorAt: record.lastErrorAt?.toISOString() ?? null,
    updatedAt: record.updatedAt.toISOString(),
  };
}

export async function getBusinessEmailConfig(
  businessId: string,
): Promise<ResolvedBusinessEmailConfig | null> {
  const record = await db.businessEmailConfig.findUnique({ where: { businessId } });
  if (!record) return null;
  const resolved = toResolved(record);
  // A config with an unreadable password (rotated BETTER_AUTH_SECRET) is
  // unusable; report it as absent so callers fall back or surface the error.
  if (!resolved.smtpPass) return null;
  return resolved;
}

export async function getBusinessEmailConfigSafe(
  businessId: string,
): Promise<SafeBusinessEmailConfig | null> {
  const record = await db.businessEmailConfig.findUnique({ where: { businessId } });
  return record ? toSafeConfig(record) : null;
}

function validatePort(port: number, label: string): void {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${label} must be a port between 1 and 65535.`);
  }
  if (!(ALLOWED_MAIL_PORTS as readonly number[]).includes(port)) {
    throw new Error(
      `${label} ${port} is not a standard mail port. Use 587 or 465 for SMTP, or 143 or 993 for IMAP.`,
    );
  }
}

/**
 * Validate host names and ports before persisting or testing. Resolves DNS so
 * a hostname pointing at the internal network is rejected up front.
 */
export async function assertSafeBusinessEmailConfig(input: BusinessEmailConfigInput): Promise<void> {
  validatePort(input.smtpPort, "SMTP port");
  const allowPrivate = isInstallerManaged();
  await resolveMailHost(input.smtpHost, { allowPrivate });
  if (input.imapEnabled) {
    if (!input.imapHost) throw new Error("Enter the IMAP host name, or turn IMAP off.");
    validatePort(input.imapPort ?? 0, "IMAP port");
    await resolveMailHost(input.imapHost, { allowPrivate });
  }
}

function connectionChanged(existing: BusinessEmailConfig, input: BusinessEmailConfigInput): boolean {
  return (
    existing.smtpHost !== input.smtpHost.trim().toLowerCase() ||
    existing.smtpPort !== input.smtpPort ||
    existing.smtpSecure !== input.smtpSecure ||
    existing.smtpUser !== input.smtpUser ||
    existing.fromEmail !== input.fromEmail ||
    existing.imapEnabled !== input.imapEnabled ||
    (existing.imapHost ?? "") !== (input.imapHost?.trim().toLowerCase() ?? "") ||
    (existing.imapPort ?? null) !== (input.imapPort ?? null) ||
    existing.imapSecure !== (input.imapSecure ?? true)
  );
}

export async function upsertBusinessEmailConfig(
  businessId: string,
  input: BusinessEmailConfigInput,
): Promise<SafeBusinessEmailConfig> {
  const existing = await db.businessEmailConfig.findUnique({ where: { businessId } });
  const smtpPassPlain = input.smtpPass?.trim() ?? "";

  if (!existing && !smtpPassPlain) {
    throw new Error("Enter the password for your email account.");
  }

  const imapEnabled = Boolean(input.imapEnabled);
  const imapPassPlain = input.imapPass?.trim() ?? "";
  // A blank IMAP password means "same as SMTP" — the UI documents it, and
  // most providers use one credential for both.
  const smtpPassStored = smtpPassPlain ? encrypt(smtpPassPlain) : (existing?.smtpPass ?? "");

  const data = {
    provider: input.provider,
    enabled: input.enabled ?? true,
    fromName: input.fromName?.trim() || null,
    fromEmail: input.fromEmail.trim().toLowerCase(),
    replyTo: input.replyTo?.trim() || null,
    smtpHost: input.smtpHost.trim().toLowerCase(),
    smtpPort: input.smtpPort,
    smtpSecure: input.smtpSecure,
    smtpUser: input.smtpUser.trim(),
    smtpPass: smtpPassStored,
    imapEnabled,
    imapHost: imapEnabled ? (input.imapHost?.trim().toLowerCase() || null) : null,
    imapPort: imapEnabled ? (input.imapPort ?? null) : null,
    imapSecure: input.imapSecure ?? true,
    imapUser: imapEnabled ? (input.imapUser?.trim() || dataUser(input)) : null,
    imapPass: imapEnabled
      ? imapPassPlain
        ? encrypt(imapPassPlain)
        : (existing?.imapPass ?? smtpPassStored)
      : null,
    imapSaveSent: imapEnabled && Boolean(input.imapSaveSent),
    ...(existing && !connectionChanged(existing, input)
      ? {}
      : { lastVerifiedAt: null, lastError: null, lastErrorAt: null }),
  };

  const record = await db.businessEmailConfig.upsert({
    where: { businessId },
    create: { businessId, ...data },
    update: data,
  });
  log("info", "email.config.upserted", { businessId, provider: record.provider });
  return toSafeConfig(record);
}

/** IMAP defaults to the SMTP username when the field is left blank. */
function dataUser(input: BusinessEmailConfigInput): string {
  return input.imapUser?.trim() || input.smtpUser.trim();
}

export async function deleteBusinessEmailConfig(businessId: string): Promise<boolean> {
  const result = await db.businessEmailConfig.deleteMany({ where: { businessId } });
  if (result.count > 0) log("info", "email.config.deleted", { businessId });
  return result.count > 0;
}

export async function markBusinessEmailVerified(businessId: string): Promise<void> {
  await db.businessEmailConfig
    .update({
      where: { businessId },
      data: { lastVerifiedAt: new Date(), lastError: null, lastErrorAt: null },
    })
    .catch(() => {});
}

export async function markBusinessEmailError(businessId: string, message: string): Promise<void> {
  await db.businessEmailConfig
    .update({
      where: { businessId },
      data: { lastError: message.slice(0, 500), lastErrorAt: new Date() },
    })
    .catch(() => {});
}

/**
 * Actionable "not configured" copy. A desktop install has no env mail server,
 * so pointing at `.env.example` is nonsense there — send the user to Settings.
 */
export function emailNotConfiguredMessage(): string {
  if (isInstallerManaged()) {
    return "Email isn’t set up yet. Add your email account in Settings → Email, then try again.";
  }
  return "Email sending is not configured for this instance.";
}
