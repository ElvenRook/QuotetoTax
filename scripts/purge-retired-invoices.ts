import "dotenv/config";
import { createPrismaClient } from "@/server/prisma-client";
import { purgeRetiredInvoiceData } from "../src/server/invoices";
import { purgeRetiredQuoteData } from "../src/server/quotations";
import { purgeAiGenerationPrompts } from "../src/server/ai/service";

/**
 * Storage-limitation sweep (UK GDPR Art. 5(1)(e)):
 *
 *  - Invoices: HMRC requires invoices (including the customer's name and
 *    address) to be kept for 6 years from the issue date — UK GDPR
 *    Art. 17(3)(b) overrides erasure for that period. Once past `retainedUntil`
 *    (issue date + 6 years, creation date for never-sent drafts), invoices are
 *    purged of personal data while the non-personal essentials HMRC still needs
 *    are kept: invoice number, amounts, dates, status, payments, line items and
 *    revision history.
 *  - Rejected quotations: kept for 12 months from rejection (re-quote /
 *    dispute window), then anonymised — number, amounts and line items survive
 *    (pricing analytics), client PII does not. Quotations with invoices are
 *    left to the invoice purge.
 *  - AI generations (§15 AI-05): prompts/responses are business content that
 *    is not needed for cost reporting past 12 months — blanked while the
 *    row itself (type, status, model, counts) is retained forever.
 *
 *   npm run db:purge-retired              # apply
 *   npm run db:purge-retired -- --dry-run # preview only, no writes
 *
 * Idempotent: re-running is a no-op for already-retired rows. Runs against
 * whatever DATABASE_URL points at — back up first (`npm run db:backup`).
 */
const db = createPrismaClient();

const DRY_RUN = process.argv.includes("--dry-run");

async function main() {
  const now = new Date();
  const expired = await db.invoice.findMany({
    where: { retainedUntil: { not: null, lte: now } },
    select: { invoiceNumber: true, retainedUntil: true, sourceQuotationId: true },
    orderBy: { retainedUntil: "asc" },
  });

  const quotationCount = new Set(
    expired.map((e) => e.sourceQuotationId).filter((q): q is string => Boolean(q)),
  ).size;

  console.log(
    `Found ${expired.length} invoice(s) past their retention date.${DRY_RUN ? " (dry run — no writes)" : ""}`,
  );
  for (const inv of expired) {
    console.log(
      `  ${inv.invoiceNumber} — retained until ${inv.retainedUntil?.toISOString().slice(0, 10)}`,
    );
  }

  const retiredQuotes = await db.quotation.findMany({
    where: {
      status: "REJECTED",
      retainedUntil: { not: null, lte: now },
      invoices: { none: {} },
    },
    select: { quoteNumber: true, retainedUntil: true },
    orderBy: { retainedUntil: "asc" },
  });

  console.log(
    `Found ${retiredQuotes.length} rejected quotation(s) past their retention date.${DRY_RUN ? " (dry run — no writes)" : ""}`,
  );
  for (const q of retiredQuotes) {
    console.log(
      `  ${q.quoteNumber} — retained until ${q.retainedUntil?.toISOString().slice(0, 10)}`,
    );
  }

  // §15 AI-05 — AI prompt/response payloads older than 12 months.
  const staleAiPrompts = await purgeAiGenerationPrompts(365, { dryRun: true });
  console.log(
    `Found ${staleAiPrompts.rows} AI generation row(s) past 12 months with stored prompt/response content.`,
  );

  if (DRY_RUN) {
    console.log(
      `Would purge ${expired.length} invoice(s), ${quotationCount} source quotation(s) and ${retiredQuotes.length} rejected quotation(s) of personal data, plus blank prompts/responses on ${staleAiPrompts.rows} AI generation row(s).`,
    );
    return;
  }

  const result = await purgeRetiredInvoiceData(now);
  const quoteResult = await purgeRetiredQuoteData(now);
  const aiResult = await purgeAiGenerationPrompts(365);
  console.log(
    `Purged ${result.invoices} invoice(s), ${result.quotations} source quotation(s) and ${quoteResult.quotations} rejected quotation(s) of personal data; blanked prompts/responses on ${aiResult.rows} AI generation row(s).`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());