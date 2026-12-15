// Per-business mail configuration (Settings → Email) integration suite.
//
// Proves the DAO contract: passwords are encrypted at rest, the client DTO
// never carries them, blank-password updates keep the stored secret, and one
// business can never read or delete another's account. Runs against its own
// throwaway Postgres schema (DATABASE_URL is overridden before app imports).

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createPgTestDb } from "../helpers/test-db";

const testDb = createPgTestDb("email-config");

let db: PrismaClient;
let emailConfig: typeof import("@/server/email-config");
let decrypt: typeof import("@/server/crypto").decrypt;
let businessA: string;
let businessB: string;

const BASE_INPUT = {
  provider: "GMAIL" as const,
  enabled: true,
  fromName: "Smith & Sons",
  fromEmail: "accounts@smith.example",
  replyTo: null,
  smtpHost: "smtp.gmail.com",
  smtpPort: 465,
  smtpSecure: true,
  smtpUser: "accounts@smith.example",
  smtpPass: "app-password-value",
  imapEnabled: false,
  imapHost: null,
  imapPort: null,
  imapSecure: true,
  imapUser: null,
  imapPass: null,
  imapSaveSent: false,
};

beforeAll(async () => {
  testDb.setup();

  [db, emailConfig, { decrypt }] = await Promise.all([
    import("@/server/db").then((m) => m.db),
    import("@/server/email-config"),
    import("@/server/crypto"),
  ]);

  const owner = await db.user.create({
    data: { name: "Email Owner", email: "email-config@test.example", emailVerified: true },
  });
  const org = await db.organization.create({
    data: { id: "org-email-config", name: "Email Config Org", slug: "org-email-config" },
  });
  const [a, b] = await Promise.all([
    db.business.create({
      data: { ownerId: owner.id, organizationId: org.id, name: "Business A", slug: "email-biz-a" },
    }),
    db.business.create({
      data: { ownerId: owner.id, organizationId: org.id, name: "Business B", slug: "email-biz-b" },
    }),
  ]);
  businessA = a.id;
  businessB = b.id;
});

afterAll(async () => {
  await db?.$disconnect();
  testDb.teardown();
});

describe("business email config storage", () => {
  it("stores the SMTP password encrypted at rest", async () => {
    const safe = await emailConfig.upsertBusinessEmailConfig(businessA, BASE_INPUT);
    expect(safe.hasPassword).toBe(true);
    expect(safe).not.toHaveProperty("smtpPass");

    const row = await db.businessEmailConfig.findUniqueOrThrow({ where: { businessId: businessA } });
    expect(row.smtpPass).not.toBe(BASE_INPUT.smtpPass);
    expect(row.smtpPass).not.toContain(BASE_INPUT.smtpPass);
    expect(decrypt(row.smtpPass)).toBe(BASE_INPUT.smtpPass);
  });

  it("returns the decrypted config server-side and a masked DTO to clients", async () => {
    const resolved = await emailConfig.getBusinessEmailConfig(businessA);
    expect(resolved?.smtpPass).toBe(BASE_INPUT.smtpPass);
    expect(resolved?.fromEmail).toBe(BASE_INPUT.fromEmail);

    const safe = await emailConfig.getBusinessEmailConfigSafe(businessA);
    expect(safe?.hasPassword).toBe(true);
    expect(JSON.stringify(safe)).not.toContain(BASE_INPUT.smtpPass);
  });

  it("keeps the stored password when a later save leaves it blank", async () => {
    await emailConfig.upsertBusinessEmailConfig(businessA, {
      ...BASE_INPUT,
      fromName: "Smith & Sons Ltd",
      smtpPass: null,
    });
    const resolved = await emailConfig.getBusinessEmailConfig(businessA);
    expect(resolved?.smtpPass).toBe(BASE_INPUT.smtpPass);
    expect(resolved?.fromName).toBe("Smith & Sons Ltd");
  });

  it("keeps lastVerifiedAt for an unchanged connection and clears it when the host changes", async () => {
    await emailConfig.markBusinessEmailVerified(businessA);
    await emailConfig.upsertBusinessEmailConfig(businessA, { ...BASE_INPUT, smtpPass: null });
    expect((await emailConfig.getBusinessEmailConfigSafe(businessA))?.lastVerifiedAt).not.toBeNull();

    await emailConfig.upsertBusinessEmailConfig(businessA, {
      ...BASE_INPUT,
      smtpHost: "smtp.example.com",
      smtpPass: null,
    });
    expect((await emailConfig.getBusinessEmailConfigSafe(businessA))?.lastVerifiedAt).toBeNull();
  });

  it("defaults the IMAP username to the SMTP username and encrypts the IMAP password", async () => {
    await emailConfig.upsertBusinessEmailConfig(businessA, {
      ...BASE_INPUT,
      smtpHost: "smtp.gmail.com",
      smtpPass: null,
      imapEnabled: true,
      imapHost: "imap.gmail.com",
      imapPort: 993,
      imapSecure: true,
      imapUser: null,
      imapPass: "imap-secret",
      imapSaveSent: true,
    });
    const resolved = await emailConfig.getBusinessEmailConfig(businessA);
    expect(resolved?.imapUser).toBe(BASE_INPUT.smtpUser);
    expect(resolved?.imapPass).toBe("imap-secret");
    expect(resolved?.imapSaveSent).toBe(true);

    const safe = await emailConfig.getBusinessEmailConfigSafe(businessA);
    expect(safe?.hasImapPassword).toBe(true);
    expect(JSON.stringify(safe)).not.toContain("imap-secret");
  });

  it("keeps the stored IMAP password when a later save leaves it blank", async () => {
    await emailConfig.upsertBusinessEmailConfig(businessA, {
      ...BASE_INPUT,
      smtpPass: null,
      imapEnabled: true,
      imapHost: "imap.gmail.com",
      imapPort: 993,
      imapPass: null,
    });
    const resolved = await emailConfig.getBusinessEmailConfig(businessA);
    expect(resolved?.imapPass).toBe("imap-secret");
  });

  it("defaults a brand-new IMAP password to the SMTP password when left blank", async () => {
    const owner = await db.user.findFirstOrThrow({ where: { email: "email-config@test.example" } });
    const org = await db.organization.findUniqueOrThrow({ where: { id: "org-email-config" } });
    const business = await db.business.create({
      data: { ownerId: owner.id, organizationId: org.id, name: "Business C", slug: "email-biz-c" },
    });

    await emailConfig.upsertBusinessEmailConfig(business.id, {
      ...BASE_INPUT,
      fromEmail: "accounts@other.example",
      smtpUser: "accounts@other.example",
      imapEnabled: true,
      imapHost: "imap.gmail.com",
      imapPort: 993,
      imapPass: null,
    });
    const resolved = await emailConfig.getBusinessEmailConfig(business.id);
    expect(resolved?.imapPass).toBe(BASE_INPUT.smtpPass);
  });

  it("rejects a non-standard port or a private host", async () => {
    await expect(
      emailConfig.assertSafeBusinessEmailConfig({ ...BASE_INPUT, smtpPort: 22 }),
    ).rejects.toThrow(/standard mail port/i);

    await expect(
      emailConfig.assertSafeBusinessEmailConfig({ ...BASE_INPUT, smtpHost: "127.0.0.1" }),
    ).rejects.toThrow(/isn’t allowed|isn't allowed/i);
  });
});

describe("business email config tenant isolation", () => {
  it("never exposes one business's config to another", async () => {
    expect(await emailConfig.getBusinessEmailConfig(businessB)).toBeNull();
    expect(await emailConfig.getBusinessEmailConfigSafe(businessB)).toBeNull();
  });

  it("cannot delete another business's config", async () => {
    expect(await emailConfig.deleteBusinessEmailConfig(businessB)).toBe(false);
    expect(await emailConfig.getBusinessEmailConfig(businessA)).not.toBeNull();
  });

  it("deletes only its own row", async () => {
    expect(await emailConfig.deleteBusinessEmailConfig(businessA)).toBe(true);
    expect(await emailConfig.getBusinessEmailConfig(businessA)).toBeNull();
    expect(await emailConfig.deleteBusinessEmailConfig(businessA)).toBe(false);
  });
});

describe("emailNotConfiguredMessage", () => {
  it("points desktop installs at Settings → Email", () => {
    const previous = process.env.QTT_INSTALLER;
    try {
      process.env.QTT_INSTALLER = "1";
      expect(emailConfig.emailNotConfiguredMessage()).toMatch(/Settings → Email/);
    } finally {
      if (previous === undefined) delete process.env.QTT_INSTALLER;
      else process.env.QTT_INSTALLER = previous;
    }
  });

  it("keeps the instance-level message for hosted deployments", () => {
    const previous = process.env.QTT_INSTALLER;
    try {
      delete process.env.QTT_INSTALLER;
      expect(emailConfig.emailNotConfiguredMessage()).toMatch(/not configured for this instance/);
    } finally {
      if (previous !== undefined) process.env.QTT_INSTALLER = previous;
    }
  });
});
