import "dotenv/config";
import { createPrismaClient } from "@/server/prisma-client";

const db = createPrismaClient();

/**
 * Migration script: convert single-owner Business model to
 * Organization-based multi-tenancy.
 *
 * Run with: npx tsx scripts/migrate-to-orgs.ts
 *
 * Safety: idempotent — skips orgs that already exist for a business.
 */

// All tenant tables that have businessId and need organizationId
const TENANT_TABLES = [
  "clientCustomField",
  "client",
  "quotation",
  "invoice",
  "invoicePayment",
  "aiGeneration",
  "emailRecord",
  "shareLink",
  "calendarEvent",
  "template",
  "attachment",
  "floorPlan",
  "recurringInvoice",
  "auditEvent",
  "taxQuarter",
  "taxAdjustment",
  "employmentIncome",
  "savingsIncome",
  "dividendIncome",
  "propertyIncome",
  "pensionContribution",
  "giftAidDonation",
  "capitalGain",
  "capitalAllowanceClaim",
  "businessExpense",
  "lineItemCategoryMapping",
  "reminderSchedule",
  "mileageLog",
  "jobCosting",
  "asset",
  "cisDeduction",
  "vatComputation",
  "receipt",
  "bankImport",
  "bankTransaction",
] as const;

async function main() {
  console.log("Starting migration to organization-based multi-tenancy...\n");

  // Step 1: Create Organizations for each Business
  const businesses = await db.business.findMany({
    include: { owner: true },
  });

  console.log(`Found ${businesses.length} business(es) to migrate.\n`);

  const businessToOrgMap = new Map<string, string>();

  for (const biz of businesses) {
    // Check if org already exists (idempotent)
    const existingOrg = await (db as unknown as typeof db).organization.findFirst({
      where: { slug: biz.slug },
    });

    let orgId: string;

    if (existingOrg) {
      orgId = existingOrg.id;
      console.log(`  Organization already exists for "${biz.name}" (id: ${orgId})`);
    } else {
      const org = await (db as unknown as typeof db).organization.create({
        data: {
          id: biz.id, // Reuse business ID for simplicity
          name: biz.name,
          slug: biz.slug,
          metadata: JSON.stringify({ migratedFrom: "business", originalOwnerId: biz.ownerId }),
          createdAt: biz.createdAt,
          updatedAt: new Date(),
        },
      });
      orgId = org.id;
      console.log(`  Created Organization "${biz.name}" (id: ${orgId})`);
    }

    businessToOrgMap.set(biz.id, orgId);

    // Link Business to Organization
    await db.business.update({
      where: { id: biz.id },
      data: { organizationId: orgId },
    });

    // Create Member record (owner role)
    const existingMember = await (db as unknown as typeof db).member.findFirst({
      where: { organizationId: orgId, userId: biz.ownerId },
    });

    if (!existingMember) {
      await (db as unknown as typeof db).member.create({
        data: {
          organizationId: orgId,
          userId: biz.ownerId,
          role: "owner",
        },
      });
      console.log(`  Added owner member: ${biz.ownerId}`);
    }

    // Set active organization on existing sessions
    await db.session.updateMany({
      where: { userId: biz.ownerId },
      data: { activeOrganizationId: orgId },
    });
  }

  console.log("\nStep 1 complete: Organizations created and linked.\n");

  // Step 2: Backfill organizationId on all tenant tables
  console.log("Step 2: Backfilling organizationId on tenant tables...\n");

  let totalRows = 0;

  for (const tableName of TENANT_TABLES) {
    const table = (db as unknown as Record<string, unknown>)[tableName];
    if (!table) {
      console.log(`  WARNING: Table "${tableName}" not found on Prisma client, skipping.`);
      continue;
    }

    // Find all rows that have no organizationId yet
    let rows: { id: string; businessId: string | null }[] = [];
    try {
      rows = await (table as { findMany: typeof db.quotation.findMany }).findMany({
        where: { organizationId: null },
        select: { id: true, businessId: true },
      });
    } catch {
      // Table may have non-nullable organizationId — all rows already have it
      console.log(`  ${tableName}: skipped (non-nullable organizationId, already populated)`);
      continue;
    }

    if (rows.length === 0) {
      console.log(`  ${tableName}: 0 rows to update`);
      continue;
    }

    // Update in batches
    let updated = 0;
    for (const row of rows) {
      const orgId = businessToOrgMap.get(row.businessId!);
      if (!orgId) {
        if (row.businessId) {
          console.log(`  WARNING: No org mapping for businessId=${row.businessId} in ${tableName}`);
        }
        continue;
      }

      await (table as { update: typeof db.quotation.update }).update({
        where: { id: row.id },
        data: { organizationId: orgId },
      });
      updated++;
    }

    totalRows += updated;
    console.log(`  ${tableName}: ${updated} rows updated`);
  }

  console.log(`\nStep 2 complete: ${totalRows} total rows updated.\n`);

  // Step 3: Verify
  console.log("Step 3: Verification...\n");

  for (const tableName of TENANT_TABLES) {
    const table = (db as unknown as Record<string, unknown>)[tableName];
    if (!table) continue;

    let orphans: number;
    try {
      orphans = await (table as { count: typeof db.quotation.count }).count({
        where: { organizationId: null },
      });
    } catch {
      // Non-nullable organizationId — no orphans possible
      continue;
    }

    if (orphans > 0) {
      console.log(`  WARNING: ${tableName} has ${orphans} rows with null organizationId`);
    }
  }

  const orgCount = await (db as unknown as typeof db).organization.count();
  const memberCount = await (db as unknown as typeof db).member.count();
  console.log(`  Organizations: ${orgCount}`);
  console.log(`  Members: ${memberCount}`);
  console.log("\nMigration complete!");
}

main()
  .catch((e) => {
    console.error("Migration failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
