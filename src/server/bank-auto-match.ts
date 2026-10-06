import "server-only";

import { db } from "@/server/db";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { isAutoMatchEligible, scoreTransaction } from "@/lib/bank-match-score";
import { loadInvoiceCandidates, matchTransactionToInvoice } from "@/server/bank-import";

// ---------------------------------------------------------------------------
// Background auto-match (reconciliation Phase B)
//
// Industry posture (Xero/QuickBooks/FreeAgent/Sage): narrow evidence, opt-in,
// visible provenance, easy undo. This sweep runs (a) right after a CSV import
// and (b) inside the daily 08:00 sweep — both gated identically:
//
//   1. BANK_AUTO_MATCH_ENABLED=true (global, dark by default), AND
//   2. the per-business toggle (BusinessSettings.bankAutoMatchEnabled), AND
//   3. only rows imported at/after bankAutoMatchEnabledAt — enabling the
//      toggle never auto-posts the existing unmatched backlog.
//
// Evidence class: reference-unique only (isAutoMatchEligible) — credits →
// invoices, exactly the outstanding balance, never expenses, never partials,
// never write-offs. Provenance is recorded as matchedVia = "AUTO_REF" and the
// row stays one click from unmatch.
// ---------------------------------------------------------------------------

/** Safety valve: never auto-post more than this many rows per business per run. */
const MAX_AUTO_MATCH_PER_RUN = 1000;

export interface AutoMatchResult {
  matched: number;
  considered: number;
  skipped: number;
  /** Why nothing ran — absent when the gates were open. */
  gate?: "env" | "settings" | "disabled";
}

/**
 * Auto-match eligible bank transactions for one business. Never throws:
 * failures are logged and reported as skipped so the calling sweep/import
 * flow is unaffected.
 */
export async function autoMatchBusiness(businessId: string): Promise<AutoMatchResult> {
  if (!env.bankAutoMatchEnabled) {
    return { matched: 0, considered: 0, skipped: 0, gate: "env" };
  }

  const settings = await db.businessSettings.findUnique({
    where: { businessId },
    select: { bankAutoMatchEnabled: true, bankAutoMatchEnabledAt: true },
  });
  if (!settings?.bankAutoMatchEnabled || !settings.bankAutoMatchEnabledAt) {
    return { matched: 0, considered: 0, skipped: 0, gate: "settings" };
  }
  const enabledAt = settings.bankAutoMatchEnabledAt;

  const business = await db.business.findUnique({
    where: { id: businessId },
    select: { ownerId: true },
  });
  if (!business) {
    return { matched: 0, considered: 0, skipped: 0, gate: "disabled" };
  }

  // New-imports-only: rows imported before the toggle was enabled stay manual.
  const eligibleRows = await db.bankTransaction.findMany({
    where: {
      businessId,
      status: "UNMATCHED",
      amountPence: { gt: 0n }, // credits only — expenses have no reference evidence
      createdAt: { gte: enabledAt },
    },
    orderBy: { date: "asc" },
    take: MAX_AUTO_MATCH_PER_RUN,
  });
  if (eligibleRows.length === 0) {
    return { matched: 0, considered: 0, skipped: 0 };
  }

  const invoiceCandidates = await loadInvoiceCandidates(businessId);
  if (invoiceCandidates.length === 0) {
    return { matched: 0, considered: 0, skipped: eligibleRows.length };
  }

  let matched = 0;
  let skipped = 0;

  for (const row of eligibleRows) {
    const amountPence = Number(row.amountPence);
    try {
      const scored = scoreTransaction(
        {
          amountPence,
          date: row.date,
          reference: row.reference,
          description: row.description,
        },
        invoiceCandidates,
        [],
      );
      const winner = scored.invoices.find((s) => isAutoMatchEligible(s, amountPence));
      if (!winner) {
        skipped++;
        continue;
      }

      await matchTransactionToInvoice(business.ownerId, businessId, row.id, winner.candidate.id, {
        matchedVia: "AUTO_REF",
      });
      matched++;
    } catch (err) {
      // Race (matched/ignored elsewhere between read and write) or a guard
      // rejection — never abort the run for one row.
      skipped++;
      log("warn", "bank.auto_match_row_failed", {
        businessId,
        transactionId: row.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  if (matched > 0) {
    log("info", "bank.auto_match_complete", {
      businessId,
      matched,
      considered: eligibleRows.length,
      skipped,
    });
  }

  return { matched, considered: eligibleRows.length, skipped };
}
