import "server-only";

import { db } from "@/server/db";
import type { QuoteStatus } from "@prisma/client";

/** Rejected quotations keep their client data for this long after rejection
 *  (re-quote / dispute window), then the operator purge anonymises them. */
export const RETAIN_REJECTED_QUOTES_YEARS = 1;

/** Pure eligibility check for the rejected-quote purge. Quotations that were
 *  invoiced are skipped — the invoice's own 6-year purge already detaches the
 *  source quotation's client PII, so they keep their data until then. */
export function rejectedQuotePastRetention(
  status: QuoteStatus,
  retainedUntil: Date | null,
  now: Date,
): boolean {
  if (status !== "REJECTED") return false;
  if (!retainedUntil) return false;
  return retainedUntil <= now;
}

/**
 * Storage-limitation sweep (UK GDPR Art. 5(1)(e), operator-run via
 * `npm run db:purge-retired`): rejected quotations past their 12-month
 * re-quote / dispute window keep their number, amounts and line items (pricing
 * analytics survive) but lose every piece of client PII. Quotations with
 * invoices are left to the invoice purge. Idempotent; returns the count.
 */
export async function purgeRetiredQuoteData(now: Date = new Date()) {
  const expired = await db.quotation.findMany({
    where: {
      status: "REJECTED",
      retainedUntil: { not: null, lte: now },
      invoices: { none: {} },
    },
    select: { id: true },
  });
  if (expired.length === 0) return { quotations: 0 };

  const retiredTitle = `[Retired quotation — ${now.toISOString().slice(0, 10)}]`;
  await db.quotation.updateMany({
    where: { id: { in: expired.map((e) => e.id) } },
    data: {
      clientId: null,
      title: retiredTitle,
      siteContact: null,
      siteAddressLine1: null,
      siteAddressLine2: null,
      siteCity: null,
      sitePostcode: null,
    },
  });
  return { quotations: expired.length };
}
