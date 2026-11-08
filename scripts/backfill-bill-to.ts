import "dotenv/config";
import { createPrismaClient } from "@/server/prisma-client";
import { billToSnapshot } from "../src/server/invoices";

/**
 * One-off data backfill for legacy invoices created before the bill-to
 * snapshot migration (20260818150000_add_invoice_bill_to_snapshot).
 *
 * That migration added the billTo* columns but did NOT backfill existing rows,
 * so older invoices have NULL snapshots and fall back to the live client
 * record on screen and in the PDF. This script snapshots each invoice's
 * client details — with the source quotation's site-address fallback, plus
 * phone and email when available — using the exact same billToSnapshot() merge
 * used at creation, so backfilled values match what a fresh save would
 * produce. Client-record values win; the quotation's site address fills gaps.
 *
 *   npm run db:backfill-bill-to              # apply
 *   npm run db:backfill-bill-to -- --dry-run # preview only, no writes
 *
 * Idempotent: only rows with billToName IS NULL are touched, so a re-run is a
 * no-op and a partial failure can simply be re-run. Runs against whatever
 * DATABASE_URL points at — back up first (`npm run db:backup`).
 */
const db = createPrismaClient();

const DRY_RUN = process.argv.includes("--dry-run");

async function main() {
  const rows = await db.invoice.findMany({
    where: { billToName: null },
    select: { id: true, invoiceNumber: true, clientId: true, sourceQuotationId: true },
    orderBy: { createdAt: "asc" },
  });

  console.log(
    `Found ${rows.length} invoice(s) without a bill-to snapshot.${DRY_RUN ? " (dry run — no writes)" : ""}`,
  );

  const filled: string[] = [];
  const skipped: string[] = [];

  for (const inv of rows) {
    const client = inv.clientId
      ? await db.client.findFirst({
          where: { id: inv.clientId, deletedAt: null },
          select: {
            name: true,
            companyName: true,
            addressLine1: true,
            addressLine2: true,
            city: true,
            county: true,
            postcode: true,
            phone: true,
            email: true,
          },
        })
      : null;

    if (!client) {
      skipped.push(`${inv.invoiceNumber} (no live client — nothing to derive)`);
      continue;
    }

    const site = inv.sourceQuotationId
      ? await db.quotation.findFirst({
          where: { id: inv.sourceQuotationId },
          select: { siteAddressLine1: true, siteAddressLine2: true, siteCity: true, sitePostcode: true },
        })
      : null;

    const snapshot = billToSnapshot(client, site);
    filled.push(
      `${inv.invoiceNumber}: ${snapshot.billToName ?? "?"}${snapshot.billToPostcode ? `, ${snapshot.billToPostcode}` : ""}`,
    );

    if (!DRY_RUN) {
      await db.invoice.update({
        where: { id: inv.id },
        data: { ...snapshot },
      });
    }
  }

  for (const line of filled) console.log(`  → ${line}`);
  for (const line of skipped) console.log(`  - ${line}`);
  console.log(`Backfilled ${DRY_RUN ? 0 : filled.length}, skipped ${skipped.length}.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());