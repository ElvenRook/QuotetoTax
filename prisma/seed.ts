import "dotenv/config";
import { createPrismaClient } from "@/server/prisma-client";
import { hashPassword } from "better-auth/crypto";

/**
 * Seed the dev database with a demo business owner (idempotent).
 *
 *   npm run db:seed
 *
 * Creates owner@example.com / Passw0rd!2026 (password meets the 12-char minimum)
 * plus a demo business + settings, matching the login documented in README.
 * Also seeds the 16 HMRC expense categories for MTD bridging (idempotent).
 */
const db = createPrismaClient();

const SEED_EMAIL = "owner@example.com";
const SEED_PASSWORD = "Passw0rd!2026";
const SEED_BUSINESS_NAME = "Acme Roofing Ltd";
const SEED_BUSINESS_SLUG = "acme-roofing-ltd";

// 22 HMRC Self Assessment expense categories (GOV.UK SA103F / SA103S)
// Cross-referenced with HMRC Helpsheet 222 and SA103F notes 2025-26.
// "Tax" (Income Tax) is NOT an allowable expense — excluded.
// Depreciation and client entertainment are included but flagged isDisallowable.
const HMRC_CATEGORIES = [
  { name: "Office costs", code: "office" },
  { name: "Travel costs", code: "travel" },
  { name: "Interest on bank and other loans", code: "interest" },
  { name: "Business premises costs (rent, rates, power)", code: "premises" },
  { name: "Advertising and marketing", code: "advertising" },
  { name: "Trade and professional subscriptions", code: "subscriptions" },
  { name: "Telephone, mobile and internet", code: "telephone" },
  { name: "Computer software (under 2 years)", code: "software" },
  { name: "Clothing and uniforms (safety gear only)", code: "clothing" },
  { name: "Staff costs (wages, NIC, pensions)", code: "staff" },
  { name: "Legal and professional fees (accountant, solicitor)", code: "legal" },
  { name: "Goods bought for resale", code: "goods" },
  { name: "Raw materials and direct costs", code: "materials" },
  { name: "CIS subcontractor payments", code: "cis" },
  { name: "Repairs and maintenance (property and equipment)", code: "repairs" },
  { name: "Bank, credit card and financial charges", code: "bankcharges" },
  { name: "Insurance (business-specific policies)", code: "insurance" },
  { name: "Irrecoverable debts written off", code: "baddebts" },
  { name: "Depreciation and loss on sale of assets", code: "depreciation", isDisallowable: true },
  { name: "Other business expenses", code: "other" },
  { name: "Mileage (simplified expenses / AMAP)", code: "mileage" },
  { name: "Client entertainment", code: "entertainment", isDisallowable: true },
  { name: "Capital allowances (AIA / writing-down)", code: "capitalallowances" },
] as const;

async function seedHmrcCategories() {
  for (const cat of HMRC_CATEGORIES) {
    await db.hmrcExpenseCategory.upsert({
      where: { code: cat.code },
      create: { name: cat.name, code: cat.code, isDisallowable: "isDisallowable" in cat ? cat.isDisallowable : false },
      update: { name: cat.name, isDisallowable: "isDisallowable" in cat ? cat.isDisallowable : false },
    });
  }
  console.log(`Seeded ${HMRC_CATEGORIES.length} HMRC expense categories.`);
}

async function main() {
  // Always ensure HMRC categories exist (independent of user seeding)
  await seedHmrcCategories();

  const existing = await db.user.findUnique({ where: { email: SEED_EMAIL } });

  let user = existing;
  if (existing) {
    // User exists — check if the credential account is intact. (Password
    // hashes are plain salted scrypt, independent of BETTER_AUTH_SECRET —
    // see audit S-08; re-create only if the account row is missing.)
    const credAccount = await db.account.findFirst({
      where: { userId: existing.id, providerId: "credential" },
    });
    if (credAccount) {
      // SEED_FORCE_PASSWORD=1 re-writes the hash to the documented seed
      // constant (e2e-setup does this so Playwright sign-in always works).
      // Default path leaves any customised password alone.
      if (process.env.SEED_FORCE_PASSWORD === "1") {
        const passwordHash = await hashPassword(SEED_PASSWORD);
        await db.account.update({
          where: { id: credAccount.id },
          data: { password: passwordHash },
        });
        console.log(
          `Seed: forced password hash refresh for ${SEED_EMAIL} (id ${existing.id}).`
        );
        return;
      }
      console.log(`Seed skipped — ${SEED_EMAIL} already exists (id ${existing.id}).`);
      return;
    }
    console.log(`User ${SEED_EMAIL} exists but credential account is missing — re-seeding password.`);
  }

  const passwordHash = await hashPassword(SEED_PASSWORD);

  if (!user) {
    user = await db.user.create({
      data: {
        name: "Demo Owner",
        email: SEED_EMAIL,
        emailVerified: true,
      },
    });
  }

  // Better Auth 1.7+ requires accountId === userId and issuer for credential accounts
  await db.account.create({
    data: {
      userId: user.id,
      providerId: "credential",
      accountId: user.id,
      issuer: "local:credential",
      password: passwordHash,
    },
  });

  const business = await db.business.create({
    data: {
      ownerId: user.id,
      name: SEED_BUSINESS_NAME,
      slug: SEED_BUSINESS_SLUG,
      contactName: "Demo Owner",
      email: SEED_EMAIL,
      phone: "01234 567890",
      addressLine1: "1 Example Street",
      city: "Manchester",
      county: "Greater Manchester",
      postcode: "M1 1AA",
      settings: {
        create: {},
      },
    },
    include: { settings: true },
  });

  // Create organization and membership for the owner (multi-tenancy)
  const org = await db.organization.upsert({
    where: { slug: SEED_BUSINESS_SLUG },
    create: {
      id: business.id,
      name: SEED_BUSINESS_NAME,
      slug: SEED_BUSINESS_SLUG,
    },
    update: {},
  });

  await db.business.update({
    where: { id: business.id },
    data: { organizationId: org.id },
  });

  await db.member.upsert({
    where: {
      organizationId_userId: { organizationId: org.id, userId: user.id },
    },
    create: {
      organizationId: org.id,
      userId: user.id,
      role: "owner",
    },
    update: {},
  });

  // Set active organization on user's sessions
  await db.session.updateMany({
    where: { userId: user.id },
    data: { activeOrganizationId: org.id },
  });

  console.log(`Seeded ${user.email} / ${SEED_PASSWORD}`);
  console.log(`Business: ${business.name} (${business.slug})`);
  console.log(`Organization: ${org.name} (${org.id})`);
}

main()
  .catch((e) => {
    console.error("Seed failed:", e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
