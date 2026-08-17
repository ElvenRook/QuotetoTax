import { PrismaClient } from "@prisma/client";
import { hashPassword } from "better-auth/crypto";

/**
 * Seed the dev database with a demo business owner (idempotent).
 *
 *   npm run db:seed
 *
 * Creates owner@example.com / Passw0rd!x (password meets the 12-char minimum)
 * plus a demo business + settings, matching the login documented in README.
 */
const db = new PrismaClient();

const SEED_EMAIL = "owner@example.com";
const SEED_PASSWORD = "Passw0rd!x";
const SEED_BUSINESS_NAME = "Acme Roofing Ltd";
const SEED_BUSINESS_SLUG = "acme-roofing-ltd";

async function main() {
  const existing = await db.user.findUnique({ where: { email: SEED_EMAIL } });
  if (existing) {
    console.log(`Seed skipped — ${SEED_EMAIL} already exists (id ${existing.id}).`);
    return;
  }

  const passwordHash = await hashPassword(SEED_PASSWORD);

  const user = await db.user.create({
    data: {
      name: "Demo Owner",
      email: SEED_EMAIL,
      emailVerified: true,
      accounts: {
        create: {
          providerId: "credential",
          accountId: SEED_EMAIL,
          password: passwordHash,
        },
      },
      businesses: {
        create: {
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
      },
    },
    include: { businesses: { include: { settings: true } } },
  });

  console.log(`Seeded ${user.email} / ${SEED_PASSWORD}`);
  console.log(`Business: ${user.businesses[0].name} (${user.businesses[0].slug})`);
}

main()
  .catch((e) => {
    console.error("Seed failed:", e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
